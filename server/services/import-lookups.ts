/** What import rows point at, found by name or email inside the actor's company. */
import { and, asc, eq, inArray, min, or, sql } from "drizzle-orm";
import type { PgColumn, PgTable } from "drizzle-orm/pg-core";
import {
  asset,
  assetCategory,
  customer,
  location,
  meterCategory,
  ownUser,
  part,
  partCategory,
  team,
  vendor,
  workOrderCategory,
  type Tx,
} from "../db/index.ts";
import { createdByActor } from "../lib/audit.ts";
import { actor } from "../lib/context.ts";
import { pickScope } from "../lib/tenant.ts";
import { type Row, rowFailure } from "./import-rows.ts";
import { type Link, linked, setLinks } from "./links.ts";
import { cleanText } from "./sanitize.ts";
import { customFieldValuesByOwner, setCustomFieldValues, type CustomFieldOwner } from "./custom-fields.ts";
import type { CustomFieldEntityType, PermissionEntity } from "../lib/enums.ts";
import { assertCanEdit, can } from "../lib/permissions.ts";

const sameText = (column: PgColumn, value: string) => sql`lower(${column}) = lower(${value})`;

type CompanyRows = PgTable & { id: PgColumn; companyId: PgColumn };

async function idWhere(tx: Tx, table: CompanyRows, column: PgColumn, value: string | null): Promise<number | null> {
  if (value === null) return null;
  const [found] = await tx
    .select({ id: table.id })
    .from(table)
    .where(and(eq(table.companyId, actor().companyId), sameText(column, value)))
    .orderBy(asc(table.id))
    .limit(1);
  return (found?.id as number | undefined) ?? null;
}

/** The oldest row for each value, all looked up in one query. */
async function idsWhere(tx: Tx, table: CompanyRows, column: PgColumn, values: string[]): Promise<number[]> {
  if (!values.length) return [];
  const text = sql`lower(${column})`;
  const rows = await tx
    .select({ id: min(table.id) })
    .from(table)
    .where(and(eq(table.companyId, actor().companyId), inArray(text, [...new Set(values)].map((value) => sql`lower(${value})`))))
    .groupBy(text);
  return rows.map((r) => r.id as number);
}

export const assetByName = (tx: Tx, name: string | null) => idWhere(tx, asset, asset.name, name);
export const locationByName = (tx: Tx, name: string | null) => idWhere(tx, location, location.name, name);
export const teamByName = (tx: Tx, name: string | null) => idWhere(tx, team, team.name, name);
export const userByEmail = (tx: Tx, email: string | null) => idWhere(tx, ownUser, ownUser.email, email);
export const usersByEmail = (tx: Tx, emails: string[]) => idsWhere(tx, ownUser, ownUser.email, emails);
export const teamsByName = (tx: Tx, names: string[]) => idsWhere(tx, team, team.name, names);
/** Text as a comma-separated cell is compared: no case, no space around commas. */
const commaList = (text: string) => text.split(",").map((part) => part.trim()).join(",").toLowerCase();

/**
 * The vendors or customers an imported row names, one for each mention, among those the actor may pick
 * and those the record already has; any other name is skipped like an unknown one. A name may hold a
 * comma itself, so known names are taken whole, longest first. Of several with one name, those already on
 * the record go first, then the oldest.
 */
async function namedIn(tx: Tx, table: typeof vendor | typeof customer, otherName: PgColumn, names: string[], link: Link, ownerId: number): Promise<number[]> {
  const text = commaList(names.join(","));
  const held = new Set((await linked(link, [ownerId], tx)).get(ownerId));
  const mine = pickScope(table.createdBy);
  const mentioned = [table.name, otherName].map((c) => sql`strpos(${`,${text},`}, ',' || regexp_replace(lower(trim(${c})), '\\s*,\\s*', ',', 'g') || ',') > 0`);
  const rows = await tx
    .select({ id: table.id, name: table.name, other: sql<string>`${otherName}` })
    .from(table)
    .where(and(eq(table.companyId, actor().companyId), or(...mentioned), mine && or(mine, inArray(table.id, [...held]))))
    .orderBy(asc(table.createdAt), asc(table.id));
  rows.sort((a, b) => Number(held.has(b.id)) - Number(held.has(a.id)));

  const known = new Map<string, number[]>();
  for (const row of rows) {
    for (const name of new Set([commaList(row.name), commaList(row.other)])) {
      if (!name) continue;
      const same = known.get(name);
      if (same) same.push(row.id);
      else known.set(name, [row.id]);
    }
  }
  // The text cut at its commas; a piece is blanked once a name has used it. Looking a name up by its first
  // piece keeps this one pass over the text, however often a name is repeated.
  const pieces: (string | null)[] = text.split(",");
  const places = new Map<string, number[]>();
  for (const [at, piece] of text.split(",").entries()) {
    const same = places.get(piece);
    if (same) same.push(at);
    else places.set(piece, [at]);
  }
  const ids = new Set<number>();
  for (const [name, matches] of [...known].sort(([a], [b]) => b.length - a.length)) {
    const parts = name.split(",");
    let next = 0;
    for (const at of places.get(parts[0]!) ?? []) {
      if (!parts.every((part, i) => pieces[at + i] === part)) continue;
      pieces.fill(null, at, at + parts.length);
      while (next < matches.length && ids.has(matches[next]!)) next++;
      if (next < matches.length) ids.add(matches[next]!);
    }
  }
  return [...ids];
}

export const customersByName = (tx: Tx, names: string[], link: Link, ownerId: number) => namedIn(tx, customer, customer.name, names, link, ownerId);
export const partsByName = (tx: Tx, names: string[]) => idsWhere(tx, part, part.name, names);
/** Vendors match on company name or contact name. */
export const vendorsByName = (tx: Tx, names: string[], link: Link, ownerId: number) => namedIn(tx, vendor, vendor.companyName, names, link, ownerId);

type CategoryTable = typeof assetCategory | typeof meterCategory | typeof partCategory | typeof workOrderCategory;

/** Java `getOrCreate`: the category a cell names, created when missing by someone who may create categories. */
export async function category(tx: Tx, table: CategoryTable, row: Row, key: string): Promise<number | undefined> {
  const name = row.text(key);
  if (name === null) return undefined;
  const clean = cleanText(name);
  const settings = actor().companySettings.id;
  const [found] = await tx
    .select({ id: table.id })
    .from(table)
    .where(and(eq(table.companySettingsId, settings), sameText(table.name, clean)))
    .limit(1);
  if (found) return found.id;
  if (!can("create", "CATEGORIES")) throw rowFailure(row.number, key, "categoryNotFound");
  const [created] = await tx
    .insert(table)
    .values({ name: clean, companySettingsId: settings, isDemo: false, ...createdByActor() })
    .returning({ id: table.id });
  return created!.id;
}

type Finder = (tx: Tx, names: string[], link: Link, ownerId: number) => Promise<number[]>;

/** Replaces what each named cell links; a cell the file does not have leaves its links alone. */
export async function linkNamed(tx: Tx, row: Row, ownerId: number, cells: [key: string, link: Link, find: Finder][]): Promise<void> {
  for (const [key, link, find] of cells) if (row.has(key)) await setLinks(link, ownerId, await find(tx, row.list(key), link, ownerId), tx);
}

/** Imported custom values overwrite the ones named; the record's other values stay. */
export async function mergeCustomFields(
  tx: Tx,
  entityType: CustomFieldEntityType,
  ownerColumn: CustomFieldOwner,
  ownerId: number,
  values: Map<number, string>,
  existed: boolean,
): Promise<void> {
  if (!values.size) return;
  const merged = new Map<number, string | null>();
  if (existed) {
    for (const v of (await customFieldValuesByOwner(ownerColumn, [ownerId], tx)).get(ownerId) ?? []) {
      merged.set(v.customField.id as number, v.value);
    }
  }
  for (const [id, value] of values) merged.set(id, value);
  await setCustomFieldValues(
    entityType,
    ownerColumn,
    ownerId,
    [...merged].map(([id, value]) => ({ id, value })),
    tx,
  );
}

export async function existingById<T extends { id: number }>(
  tx: Tx,
  table: CompanyRows,
  ids: number[],
  entity: PermissionEntity,
): Promise<Map<number, T>> {
  if (!ids.length) return new Map();
  const rows = (await tx
    .select()
    .from(table)
    .where(and(eq(table.companyId, actor().companyId), inArray(table.id, ids)))
    .orderBy(table.id)
    .for("update")) as (T & { createdBy: number | null })[];
  // Changing a record through an import takes the same right as editing it.
  for (const row of rows) assertCanEdit(entity, row.createdBy);
  return new Map(rows.map((r) => [r.id, r]));
}
