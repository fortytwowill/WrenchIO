#!/usr/bin/env bash
# Restores a backup into EMPTY database and file volumes. Refuses to overwrite existing data.
# Usage: scripts/restore.sh <backup-directory>
set -euo pipefail
cd "$(dirname "$0")/.."
source_dir="${1:?usage: scripts/restore.sh <backup-directory>}"
[ -s "$source_dir/database.dump" ] || { echo "No database.dump in $source_dir" >&2; exit 1; }
kiri compose up -d --wait db minio
tables=$(kiri compose exec -T db sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Atc "select count(*) from information_schema.tables where table_schema = '\''public'\''"')
[ "$tables" = "0" ] || { echo "The database is not empty ($tables tables). Restore into a new volume." >&2; exit 1; }
# A dump carries the policies and grants but not the roles, so those come first.
kiri compose run --rm --build app bun server/db/migrate.ts --roles-only
kiri compose exec -T db sh -c 'pg_restore --no-owner --exit-on-error -U "$POSTGRES_USER" -d "$POSTGRES_DB"' < "$source_dir/database.dump"
if [ -s "$source_dir/files.tar" ]; then
  kiri compose run --rm -T files-tool tar -C /data -xf - < "$source_dir/files.tar"
  kiri compose restart minio
fi
echo "Restored. Start the app with: kiri compose up -d"
