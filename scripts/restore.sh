#!/usr/bin/env bash
# Restores a backup into EMPTY database and file volumes. Refuses to overwrite existing data.
# Usage: scripts/restore.sh <backup-directory>
# An encrypted backup also needs BACKUP_PASSPHRASE_FILE.
set -euo pipefail
cd "$(dirname "$0")/.."
source_dir="${1:?usage: scripts/restore.sh <backup-directory>}"

suffix=""
plain() { cat "$1"; }
if [ -s "$source_dir/database.dump.enc" ]; then
  [ -s "${BACKUP_PASSPHRASE_FILE:-}" ] || { echo "This backup is encrypted: set BACKUP_PASSPHRASE_FILE" >&2; exit 1; }
  suffix=".enc"
  # The same settings as backup.sh.
  plain() { openssl enc -d -aes-256-cbc -pbkdf2 -iter 600000 -md sha256 -pass "file:$BACKUP_PASSPHRASE_FILE" -in "$1"; }
elif [ -n "${BACKUP_PASSPHRASE_FILE:-}" ]; then
  # Whoever can write to the backups, without the passphrase, could have put a dump of their own here.
  echo "This backup is not encrypted, but BACKUP_PASSPHRASE_FILE is set. Unset it only if you know the backup was made without a passphrase." >&2
  exit 1
fi
dump="$source_dir/database.dump$suffix"
files="$source_dir/files.tar$suffix"
[ -s "$dump" ] || { echo "No database.dump in $source_dir" >&2; exit 1; }
# A wrong passphrase or a cut-off file must stop here, before anything is written.
for file in "$dump" "$files"; do
  [ ! -s "$file" ] || plain "$file" > /dev/null || { echo "Cannot read $file" >&2; exit 1; }
done

kiri compose up -d --wait db minio
tables=$(kiri compose exec -T db sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Atc "select count(*) from information_schema.tables where table_schema = '\''public'\''"')
[ "$tables" = "0" ] || { echo "The database is not empty ($tables tables). Restore into a new volume." >&2; exit 1; }
# A dump carries the policies and grants but not the roles, so those come first.
kiri compose run --rm --build app bun server/db/migrate.ts --roles-only
plain "$dump" | kiri compose exec -T db sh -c 'pg_restore --no-owner --exit-on-error -U "$POSTGRES_USER" -d "$POSTGRES_DB"'
# Sessions and links ended since the backup would work again. A database from Atlas CMMS has neither table.
kiri compose exec -T db sh -c 'psql -v ON_ERROR_STOP=1 -q -U "$POSTGRES_USER" -d "$POSTGRES_DB"' <<'SQL'
DO $$ BEGIN
  IF to_regclass('public.session') IS NOT NULL THEN DELETE FROM public.session; END IF;
  IF to_regclass('public.verification') IS NOT NULL THEN DELETE FROM public.verification; END IF;
END $$;
SQL
if [ -s "$files" ]; then
  plain "$files" | kiri compose run --rm -T files-tool tar -C /data -xf -
  kiri compose restart minio
fi
echo "Restored. Start the app with: kiri compose up -d"
