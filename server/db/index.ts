import postgres from "postgres";
import { config } from "../config.ts";
import { assertRuntimeRole as assertRuntimeRoleOf } from "./roles.ts";
import * as schema from "./schema.ts";
import * as relations from "./relations.ts";
import { currentScope, systemScope } from "./scope.ts";
import { scopedDb } from "./scoped.ts";

export const sql = postgres(config.DATABASE_URL, {
  max: 10,
  onnotice: () => {},
  // Java wrote `timestamp without time zone` columns as UTC; keep the session in UTC too.
  connection: { TimeZone: "UTC" },
});

/** The rows of the current scope (./scope.ts). Outside one, every statement is refused. */
export const db = scopedDb(sql, { ...schema, ...relations }, currentScope);
/** Across companies: sign-in, global uniqueness and system tables. */
export const systemDb = scopedDb(sql, { ...schema, ...relations }, () => systemScope);
export const assertRuntimeRole = () => assertRuntimeRoleOf(sql);
export type Db = typeof db;
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
export * from "./schema.ts";
