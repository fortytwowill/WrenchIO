/** The backup and upgrade scripts, run in an empty folder with a stand-in for `kiri`. */
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vitest";

const KIRI = `#!/bin/sh
case "$*" in
  *psql*) echo 0 ;;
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
});
