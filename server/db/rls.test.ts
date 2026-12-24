import { getTableColumns, getTableName, is } from "drizzle-orm";
import { PgTable } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";
import { RULES } from "./rls.ts";
import * as schema from "./schema.ts";

const columns = new Map<string, Set<string>>(
  Object.values(schema).flatMap((value) =>
    is(value, PgTable) ? [[getTableName(value), new Set(Object.values(getTableColumns(value)).map((column) => column.name))] as const] : [],
  ),
);

describe("row-level security rules", () => {
  it("cover every table of the schema and no other", () => {
    expect(Object.keys(RULES).sort()).toEqual([...columns.keys()].sort());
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
