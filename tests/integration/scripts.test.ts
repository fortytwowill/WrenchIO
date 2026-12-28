/** The backup and upgrade scripts, run in an empty folder with a stand-in for `kiri`. */
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import postgres from "postgres";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { TEST_DATABASE_URL } from "./support.ts";

const KIRI = `#!/bin/sh
case "$*" in
  *"select count"*) echo 0 ;;
  *psql*) cat >> "\${RAN_SQL:-/dev/null}" ;;
  *pg_dump*|*"-cf -"*) echo data ;;
  *pg_restore*|*"-xf -"*) cat >> "\${RESTORED:-/dev/null}" ;;
esac
`;

describe("scripts that write a copy of the data", () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "wrenchio-scripts-"));
    cpSync(new URL("../../scripts/", import.meta.url).pathname, join(dir, "scripts"), { recursive: true });
    mkdirSync(join(dir, "bin"));
    writeFileSync(join(dir, "bin/kiri"), KIRI);
    chmodSync(join(dir, "bin/kiri"), 0o755);
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  test.each([
    ["backup.sh", []],
    ["upgrade-from-atlas.sh", ["old-db", "old-files"]],
  ])("%s keeps them to the account that ran it", (script, args) => {
    // The permissions most systems give new files: readable by everyone.
    const run = Bun.spawnSync(["sh", "-c", 'umask 022; exec "$@"', "sh", join(dir, "scripts", script), ...args], {
      env: { PATH: `${join(dir, "bin")}:${process.env.PATH}`, OLD_DB_USER: "atlas" },
    });
    expect(run.exitCode, run.stderr.toString()).toBe(0);
    const [made] = readdirSync(join(dir, "backups"));
    const target = join(dir, "backups", made!);
    const mode = (path: string) => (statSync(path).mode & 0o777).toString(8);
    expect(mode(target)).toBe("700");
    for (const file of ["database.dump", "files.tar"]) {
      expect(statSync(join(target, file)).size, file).toBeGreaterThan(0);
      expect(mode(join(target, file)), file).toBe("600");
    }
  });

  test("encrypts a backup when given a passphrase, and restores it only with that one", () => {
    const run = (script: string, args: string[], env: Record<string, string>) =>
      Bun.spawnSync([join(dir, "scripts", script), ...args], { env: { PATH: `${join(dir, "bin")}:${process.env.PATH}`, ...env } });
    writeFileSync(join(dir, "passphrase"), "correct horse\n");
    writeFileSync(join(dir, "wrong"), "battery staple\n");
    const backup = run("backup.sh", [], { BACKUP_PASSPHRASE_FILE: join(dir, "passphrase") });
    expect(backup.exitCode, backup.stderr.toString()).toBe(0);
    const target = join(dir, "backups", readdirSync(join(dir, "backups"))[0]!);
    expect(readdirSync(target).sort()).toEqual(["database.dump.enc", "files.tar.enc"]);
    expect(readFileSync(join(target, "database.dump.enc"), "latin1")).not.toContain("data");

    const restored = join(dir, "restored");
    for (const env of [{}, { BACKUP_PASSPHRASE_FILE: join(dir, "wrong") }] as Record<string, string>[]) {
      expect(run("restore.sh", [target], { RESTORED: restored, ...env }).exitCode).not.toBe(0);
    }
    expect(existsSync(restored)).toBe(false);
    const good = run("restore.sh", [target], { RESTORED: restored, BACKUP_PASSPHRASE_FILE: join(dir, "passphrase") });
    expect(good.exitCode, good.stderr.toString()).toBe(0);
    expect(readFileSync(restored, "utf8")).toBe("data\ndata\n");
  });

  test("restores no plain copy while a passphrase is set, except the one an upgrade just made", () => {
    const run = (script: string, args: string[], env: Record<string, string> = {}) =>
      Bun.spawnSync([join(dir, "scripts", script), ...args], { env: { PATH: `${join(dir, "bin")}:${process.env.PATH}`, OLD_DB_USER: "atlas", ...env } });
    writeFileSync(join(dir, "passphrase"), "correct horse\n");
    const key = { BACKUP_PASSPHRASE_FILE: join(dir, "passphrase") };
    const planted = join(dir, "planted");
    mkdirSync(planted);
    writeFileSync(join(planted, "database.dump"), "data\n");
    const restored = join(dir, "restored");

    const refused = run("restore.sh", [planted], { RESTORED: restored, ...key });
    expect(refused.exitCode).not.toBe(0);
    expect(refused.stderr.toString()).toContain("not encrypted");
    expect(existsSync(restored)).toBe(false);
    expect(run("restore.sh", [planted], { RESTORED: restored }).exitCode).toBe(0);

    const upgrade = run("upgrade-from-atlas.sh", ["old-db", "old-files"], key);
    expect(upgrade.exitCode, upgrade.stderr.toString()).toBe(0);
  });

  test.skipIf(!TEST_DATABASE_URL)("leaves nobody signed in after a restore, and still restores a database from Atlas CMMS", async () => {
    const backup = join(dir, "backup");
    mkdirSync(backup);
    writeFileSync(join(backup, "database.dump"), "data\n");
    const ran = join(dir, "ran.sql");
    writeFileSync(ran, "");
    const run = Bun.spawnSync([join(dir, "scripts/restore.sh"), backup], { env: { PATH: `${join(dir, "bin")}:${process.env.PATH}`, RAN_SQL: ran } });
    expect(run.exitCode, run.stderr.toString()).toBe(0);
    const sql = readFileSync(ran, "utf8");

    const admin = postgres(TEST_DATABASE_URL!, { max: 1 });
    const name = `test_restore_${crypto.randomUUID().slice(0, 8)}`;
    await admin.unsafe(`CREATE DATABASE ${name}`);
    const url = new URL(TEST_DATABASE_URL!);
    url.pathname = `/${name}`;
    const restored = postgres(url.href, { max: 1 });
    try {
      await restored.unsafe(sql);
      await restored`create table session as select 1 as id`;
      await restored`create table verification as select 1 as id`;
      await restored.unsafe(sql);
      expect(await restored`select id from session union all select id from verification`).toHaveLength(0);
    } finally {
      await restored.end();
      await admin.unsafe(`DROP DATABASE ${name}`);
      await admin.end();
    }
  });
});
