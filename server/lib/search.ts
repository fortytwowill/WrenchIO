import { and, asc, count, desc, eq, gt, gte, inArray, isNotNull, isNull, lt, lte, ne, or, type SQL, sql } from "drizzle-orm";
import type { PgColumn, PgTable } from "drizzle-orm/pg-core";
import { z } from "zod";
import { db } from "../db/index.ts";
import { Priority, StatusStatus } from "./enums.ts";
import { byIds } from "./dto.ts";
import { badRequest } from "./errors.ts";
import { page, type Page } from "./page.ts";

export interface FilterField {
  field: string;
  value?: unknown;
  values?: unknown[];
  operation: string;
  enumName?: string | null;
  alternatives?: FilterField[] | null;
}

const filterField: z.ZodType<FilterField> = z.lazy(() =>
  z.object({
    field: z.string(),
    value: z.unknown().optional(),
    values: z.array(z.unknown()).max(1000).optional(),
    operation: z.string(),
    enumName: z.string().nullish(),
    alternatives: z.array(filterField).max(20).nullish(),
  }),
);

/** Far past any real list, so the offset stays a number the database accepts. */
export const MAX_PAGE_NUM = 100_000;

export const searchCriteria = z.object({
  filterFields: z.array(filterField).max(50).default([]),
  direction: z.enum(["ASC", "DESC"]).default("ASC"),
  pageNum: z.coerce.number().int().min(0).max(MAX_PAGE_NUM).default(0),
  pageSize: z.coerce.number().int().min(1).max(10_000).default(10),
  sortField: z.string().default("id"),
});
export type SearchCriteria = z.infer<typeof searchCriteria>;

/**
 * One searchable name. A plain column, or a column reached through `exists` (a related row or a join
 * table). `enum` maps enum names sent by clients to the ordinal the database stores.
 */
export type SearchField =
  | PgColumn
  | { column: PgColumn; enum?: readonly string[]; exists?: (condition: SQL) => SQL };

/** Only the names listed here can be searched or sorted on. */
export type SearchFields = Record<string, SearchField>;

function convert(value: unknown, column: PgColumn, values: readonly string[] | undefined, enumName?: string | null): unknown {
  const names = values ?? (enumName === "PRIORITY" ? Priority : enumName === "STATUS" ? StatusStatus : undefined);
  if (names && typeof value === "string" && Number.isNaN(Number(value))) return names.indexOf(value);
  if (column.dataType === "date" && (typeof value === "string" || typeof value === "number")) {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) throw badRequest("errors.invalidSearchField", { field: column.name });
    return date;
  }
  return value;
}

const like = (column: PgColumn, pattern: string): SQL =>
  sql`unaccent(lower(${column}::text)) like unaccent(${pattern})`;

function condition(filter: FilterField, fields: SearchFields): SQL | undefined {
  const spec = Object.hasOwn(fields, filter.field) ? fields[filter.field]! : undefined;
  if (!spec) throw badRequest("errors.invalidSearchField", { field: filter.field });
  const { column, exists, enum: names } = "column" in spec ? spec : { column: spec, exists: undefined, enum: undefined };
  const to = (v: unknown) => convert(v, column, names, filter.enumName);
  const text = () => String(filter.value ?? "").toLowerCase().replace(/[\\%_]/g, "\\$&");
  const list = () => (filter.values ?? []).map(to);

  let test: SQL;
  let negate = false;
  switch (filter.operation) {
    case "nc":
      negate = true;
    // falls through
    case "cn":
      test = like(column, `%${text()}%`);
      break;
    case "bn":
      negate = true;
    // falls through
    case "bw":
      test = like(column, `${text()}%`);
      break;
    case "en":
      negate = true;
    // falls through
    case "ew":
      test = like(column, `%${text()}`);
      break;
    case "eq":
      test = eq(column, to(filter.value));
      break;
    case "ne":
      test = ne(column, to(filter.value));
      break;
    case "nu":
      test = isNull(column);
      break;
    case "nn":
      test = isNotNull(column);
      break;
    case "gt":
      test = gt(column, to(filter.value));
      break;
    case "ge":
      test = gte(column, to(filter.value));
      break;
    case "lt":
      test = lt(column, to(filter.value));
      break;
    case "le":
      test = lte(column, to(filter.value));
      break;
    case "in":
    case "inm": {
      const values = list();
      test = values.length ? inArray(column, values) : sql`false`;
      break;
    }
    default:
      throw badRequest("errors.invalidSearchField", { field: filter.field });
  }
  if (exists) test = exists(test);
  if (negate) test = sql`not (${test})`;
  const alternatives = (filter.alternatives ?? []).map((a) => condition(a, fields));
  return alternatives.length ? or(...alternatives, test) : test;
}

/** AND of every filter; each filter is OR-ed with its alternatives. */
export function searchWhere(criteria: SearchCriteria, fields: SearchFields): SQL | undefined {
  return and(...criteria.filterFields.map((f) => condition(f, fields)));
}

export function searchOrder(criteria: SearchCriteria, fields: SearchFields, id: PgColumn): SQL[] {
  const spec = Object.hasOwn(fields, criteria.sortField) ? fields[criteria.sortField] : undefined;
  const direction = criteria.direction === "DESC" ? desc : asc;
  if (!spec || ("column" in spec && spec.exists)) {
    if (criteria.sortField !== "id") throw badRequest("errors.invalidSearchField", { field: criteria.sortField });
    return [direction(id)];
  }
  return [direction("column" in spec ? spec.column : spec), asc(id)];
}

/**
 * Runs a search: returns the ids of one page plus the total. `scope` is the company (and permission)
 * restriction and must never be omitted for company data.
 */
export async function searchPage(
  table: PgTable & { id: PgColumn },
  fields: SearchFields,
  criteria: SearchCriteria,
  scope: SQL | undefined,
): Promise<Page<number>> {
  const where = and(scope, searchWhere(criteria, fields));
  const [rows, [total]] = await Promise.all([
    db
      .select({ id: table.id })
      .from(table)
      .where(where)
      .orderBy(...searchOrder(criteria, fields, table.id))
      .limit(criteria.pageSize)
      .offset(criteria.pageNum * criteria.pageSize),
    db.select({ n: count() }).from(table).where(where),
  ]);
  return page(rows.map((r) => r.id as number), total!.n, criteria);
}

/** `searchPage` with the rows of the page, in its order, as `show` gives them. */
export async function searchRows<T extends PgTable & { id: PgColumn }, R>(
  table: T,
  fields: SearchFields,
  criteria: SearchCriteria,
  scope: SQL | undefined,
  show: (rows: T["$inferSelect"][]) => R[] | Promise<R[]>,
): Promise<Page<R>> {
  const found = await searchPage(table, fields, criteria, scope);
  const rows = await byIds(table, found.content);
  // A row deleted since the first query is left out.
  return { ...found, content: await show(found.content.filter((id) => rows.has(id)).map((id) => rows.get(id)!)) };
}
