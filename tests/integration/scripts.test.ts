/** The backup and upgrade scripts, run in an empty folder with a stand-in for `kiri`. */
import { chmodSync, cpSync, mkdirSync, mkdtempSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vitest";

const KIRI = `#!/bin/sh
case "$*" in
  *psql*) echo 0 ;;
  *pg_dump*|*"-cf -"*) echo data ;;
  *pg_restore*|*"-xf -"*) cat > /dev/null ;;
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
});
