import { getTableColumns, getTableName, is } from "drizzle-orm";
import { PgTable, getTableConfig } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";
import { REFS, RULES } from "./rls.ts";
import * as schema from "./schema.ts";

const tables = Object.values(schema).filter((value) => is(value, PgTable)) as PgTable[];
const columns = new Map<string, Set<string>>(
  tables.map((table) => [getTableName(table), new Set(Object.values(getTableColumns(table)).map((column) => column.name))]),
);
/** `table.column>parent` for every foreign key of the schema. */
const foreignKeys = tables.flatMap((table) =>
  getTableConfig(table).foreignKeys.map((key) => {
    const { columns: from, foreignTable } = key.reference();
    return { table: getTableName(table), column: from.map((column) => column.name).join(), parent: getTableName(foreignTable) };
  }),
);

describe("row-level security rules", () => {
  it("cover every table of the schema and no other", () => {
    expect(Object.keys(RULES).sort()).toEqual([...columns.keys()].sort());
  });

  it("check every reference a company can write", () => {
    const unchecked = foreignKeys.filter(
      ({ table, column, parent }) =>
        /INSERT|UPDATE/.test(RULES[table]!.grants) &&
        !RULES[table]!.checked.includes(column) &&
        // Every company reads every row of the parent.
        RULES[parent]!.policies[0]?.using !== "true" &&
        REFS[table]?.[column] !== parent &&
        // A copy of values already stored.
        table !== "work_order_aud",
    );
    expect(unchecked).toEqual([]);
  });

  it("list only real references, to tables a company can read", () => {
    const known = new Set(foreignKeys.map((key) => `${key.table}.${key.column}>${key.parent}`));
    for (const [table, refs] of Object.entries(REFS)) {
      for (const [column, parent] of Object.entries(refs)) {
        expect(known, `${table}.${column}`).toContain(`${table}.${column}>${parent}`);
        expect(RULES[parent]!.grants, parent).toContain("SELECT");
      }
    }
  });

  it("name only tables and columns that exist", () => {
    for (const [table, rule] of Object.entries(RULES)) {
      for (const reference of rule.columns) {
        const [owner, column] = reference.split(".");
        expect(columns.get(owner!), `${table}: ${reference}`).toContain(column);
      }
    }
  });
});
