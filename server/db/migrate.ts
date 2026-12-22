import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import { loadEnv } from "../env.ts";

const MIGRATIONS = new URL("../drizzle/", import.meta.url).pathname;
/** The last Liquibase change set of the Java app. A database behind it must run that release first. */
const LAST_LIQUIBASE_CHANGESET = "2026_12_21_invitation_token";

/**
 * A database created by the Java app already holds the baseline schema: record the baseline as
 * applied instead of running it, after checking the database is at the final Java schema.
 */
async function adoptLegacyDatabase(sql: postgres.Sql): Promise<void> {
  const [{ legacy }] = await sql<{ legacy: boolean }[]>`
    SELECT to_regclass('public.databasechangelog') IS NOT NULL AS legacy`;
  if (!legacy) return;
  const [{ tracked }] = await sql<{ tracked: boolean }[]>`
    SELECT to_regclass('drizzle.__drizzle_migrations') IS NOT NULL AS tracked`;
  if (tracked && (await sql`SELECT 1 FROM drizzle.__drizzle_migrations LIMIT 1`).length) return;

  const last = await sql`SELECT 1 FROM databasechangelog WHERE id = ${LAST_LIQUIBASE_CHANGESET}`;
  if (!last.length) {
    throw new Error(
      `This database is older than the last Java release (missing change set ${LAST_LIQUIBASE_CHANGESET}). ` +
        "Start the last Java release once to bring it up to date, then run this migration again.",
    );
  }
  const journal = JSON.parse(readFileSync(`${MIGRATIONS}meta/_journal.json`, "utf8")) as {
    entries: { tag: string; when: number }[];
  };
  const baseline = journal.entries[0]!;
  const hash = createHash("sha256")
    .update(readFileSync(`${MIGRATIONS}${baseline.tag}.sql`, "utf8"))
    .digest("hex");
  await sql`CREATE SCHEMA IF NOT EXISTS drizzle`;
  await sql`CREATE TABLE IF NOT EXISTS drizzle.__drizzle_migrations (id SERIAL PRIMARY KEY, hash text NOT NULL, created_at bigint)`;
  await sql`INSERT INTO drizzle.__drizzle_migrations (hash, created_at) VALUES (${hash}, ${baseline.when})`;
  console.log("Existing database adopted: baseline recorded without running it.");
}

export async function runMigrations(url: string): Promise<void> {
  const sql = postgres(url, { max: 1, onnotice: () => {} });
  try {
    await adoptLegacyDatabase(sql);
    await migrate(drizzle(sql), { migrationsFolder: MIGRATIONS });
  } finally {
    await sql.end();
  }
}

if (import.meta.main) {
  loadEnv();
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  await runMigrations(url);
  console.log("Database is up to date.");
}
