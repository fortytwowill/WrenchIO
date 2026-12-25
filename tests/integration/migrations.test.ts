/** Migrations that move data, on a database that already holds some. */
import { randomUUID } from "node:crypto";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { TEST_DATABASE_URL } from "./support.ts";

const MIGRATIONS = new URL("../../server/drizzle/", import.meta.url).pathname;

describe.skipIf(!TEST_DATABASE_URL)("dropping the copy of the password", () => {
  const name = `test_${randomUUID().replaceAll("-", "").slice(0, 16)}`;
  const earlier = mkdtempSync(join(tmpdir(), "wrenchio-migrations-"));
  let admin: postgres.Sql;
  let sql: postgres.Sql;

  beforeAll(async () => {
    admin = postgres(TEST_DATABASE_URL!, { max: 1, onnotice: () => {} });
    await admin.unsafe(`CREATE DATABASE ${name}`);
    const url = new URL(TEST_DATABASE_URL!);
    url.pathname = `/${name}`;
    sql = postgres(url.href, { max: 1, onnotice: () => {} });
    // The migrations up to the one before the drop.
    cpSync(MIGRATIONS, earlier, { recursive: true });
    const journal = JSON.parse(readFileSync(join(earlier, "meta/_journal.json"), "utf8")) as { entries: { tag: string }[] };
    const drop = journal.entries.findIndex((entry) => entry.tag === "0008_drop_own_user_password");
    writeFileSync(join(earlier, "meta/_journal.json"), JSON.stringify({ ...journal, entries: journal.entries.slice(0, drop) }));
    await migrate(drizzle(sql), { migrationsFolder: earlier });
    await sql`INSERT INTO role (id, name, paid, role_type) VALUES (900001, 'R', false, 1)`;
  }, 90_000);
  afterAll(async () => {
    rmSync(earlier, { recursive: true, force: true });
    await sql?.end();
    await admin.unsafe(`DROP DATABASE ${name} WITH (FORCE)`);
    await admin.end();
  });

  const person = (id: number, authUserId: string | null) => sql`
    INSERT INTO own_user (id, email, username, first_name, last_name, password, auth_user_id, role_id, rate,
      enabled, enabled_in_subscription, owns_company, created_at, updated_at)
    VALUES (${id}, ${`${id}@example.test`}, ${`u${id}`}, 'A', 'B', ${`hash-${id}`}, ${authUserId}, 900001, 0,
      true, true, false, now(), now())`;
  const columnLeft = async () =>
    (await sql`SELECT 1 FROM information_schema.columns WHERE table_name = 'own_user' AND column_name = 'password'`).length === 1;

  it("stops while a password has nowhere to go, and keeps every one once it has", async () => {
    await sql`INSERT INTO "user" (id, name, email) VALUES ('auth-1', 'A', '1@example.test')`;
    await person(900001, "auth-1");
    await person(900002, null);
    await expect(migrate(drizzle(sql), { migrationsFolder: MIGRATIONS })).rejects.toMatchObject({
      cause: { message: expect.stringContaining("1 person(s) have a password no credential account holds") },
    });
    expect(await columnLeft()).toBe(true);
    // Nothing of a refused run stays, the backfill included.
    expect(await sql`SELECT 1 FROM account`).toHaveLength(0);

    await sql`DELETE FROM own_user WHERE id = 900002`;
    // Opened by single sign-on: the column held a hash of a random UUID, which must not become a way in.
    await sql`INSERT INTO "user" (id, name, email) VALUES ('auth-3', 'C', '3@example.test')`;
    await person(900003, "auth-3");
    await sql`UPDATE own_user SET created_via_sso = true WHERE id = 900003`;
    await sql`INSERT INTO account (id, account_id, provider_id, user_id, updated_at) VALUES ('sso-3', 'sub-3', 'okta', 'auth-3', now())`;
    await sql`INSERT INTO push_notification_token (token, user_id) VALUES ('old-device', 900001)`;
    await migrate(drizzle(sql), { migrationsFolder: MIGRATIONS });
    expect(await sql`SELECT 1 FROM push_notification_token`).toHaveLength(0);
    expect(await columnLeft()).toBe(false);
    expect(await sql`SELECT user_id, provider_id, password FROM account ORDER BY user_id`).toEqual([
      { user_id: "auth-1", provider_id: "credential", password: "hash-900001" },
      { user_id: "auth-3", provider_id: "okta", password: null },
    ]);
  });
});
