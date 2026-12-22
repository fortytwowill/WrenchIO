import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { config } from "../config.ts";
import * as schema from "./schema.ts";
import * as relations from "./relations.ts";

export const sql = postgres(config.DATABASE_URL, {
  max: 10,
  onnotice: () => {},
  // Java wrote `timestamp without time zone` columns as UTC; keep the session in UTC too.
  connection: { TimeZone: "UTC" },
});

export const db = drizzle(sql, { schema: { ...schema, ...relations } });
export type Db = typeof db;
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
export * from "./schema.ts";
