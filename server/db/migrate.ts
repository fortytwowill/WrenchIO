import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { PgBoss } from "pg-boss";
import postgres from "postgres";
import { loadEnv } from "../env.ts";
import { applyRls } from "./rls.ts";
import { GROUP_ROLES, ensureGroupRoles, provisionLogin } from "./roles.ts";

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

/**
 * pg-boss's tables are installed by the owner, and the runtime login gets direct access to them:
 * the queue connects without switching to a group role.
 */
async function installQueue(ownerUrl: string): Promise<void> {
  const boss = new PgBoss({ connectionString: ownerUrl, supervise: false, schedule: false });
  await boss.start();
  await boss.stop();
}

async function grantQueue(owner: postgres.Sql, loginUrl: string): Promise<void> {
  const login = `"${decodeURIComponent(new URL(loginUrl).username)}"`;
  for (const statement of [
    `GRANT USAGE ON SCHEMA pgboss TO ${login}`,
    `GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA pgboss TO ${login}`,
    `GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA pgboss TO ${login}`,
    `GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA pgboss TO ${login}`,
  ]) {
    await owner.unsafe(statement);
  }
}

/**
 * Migrations, the job queue's schema and row-level security, as the database owner. `loginUrl` is
 * what the server will connect with; `provision` creates or updates that login.
 */
export async function runMigrations(ownerUrl: string, { loginUrl, provision }: { loginUrl: string; provision: boolean }): Promise<void> {
  const sql = postgres(ownerUrl, { max: 1, onnotice: () => {} });
  try {
    await adoptLegacyDatabase(sql);
    await migrate(drizzle(sql), { migrationsFolder: MIGRATIONS });
    await installQueue(ownerUrl);
    await applyRls(sql);
    if (provision) await provisionLogin(sql, loginUrl, GROUP_ROLES);
    await grantQueue(sql, loginUrl);
  } finally {
    await sql.end();
  }
}

/** The roles alone, for before a dump is restored into a new cluster: a dump carries no roles. */
export async function createRoles(ownerUrl: string, loginUrl: string): Promise<void> {
  const sql = postgres(ownerUrl, { max: 1, onnotice: () => {} });
  try {
    await ensureGroupRoles(sql);
    await provisionLogin(sql, loginUrl, GROUP_ROLES);
  } finally {
    await sql.end();
  }
}

if (import.meta.main) {
  loadEnv();
  const owner = process.env.MIGRATION_DATABASE_URL;
  const loginUrl = process.env.DATABASE_URL;
  if (!owner || !loginUrl) throw new Error("Set MIGRATION_DATABASE_URL (the database owner) and DATABASE_URL (the app's login)");
  if (process.argv.includes("--roles-only")) await createRoles(owner, loginUrl);
  else await runMigrations(owner, { loginUrl, provision: true });
  console.log("Database is up to date.");
}
