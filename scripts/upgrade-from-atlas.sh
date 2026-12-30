#!/usr/bin/env bash
# Moves an existing Atlas CMMS (Java, PostgreSQL 16) installation to WrenchIO (PostgreSQL 19).
# Reads the old volumes and never changes them, so the old stack can be started again to roll back.
# Usage: scripts/upgrade-from-atlas.sh <old-postgres-volume> <old-minio-volume>
#   find them with: kiri volume ls      (usually atlas-cmms_postgres_data atlas-cmms_minio_data)
# Settings: OLD_DB_USER (default: POSTGRES_USER), OLD_DB_NAME (default: atlas).
set -euo pipefail
# The copy holds password hashes and every company's records: only this account may read it.
umask 077
cd "$(dirname "$0")/.."
old_db="${1:?old PostgreSQL volume}"
old_files="${2:?old MinIO volume}"
# Read, do not source: .env values such as cron lines and "Name <address>" are not shell syntax.
old_user="${OLD_DB_USER:-$(sed -n 's/^POSTGRES_USER=//p' .env)}"
old_name="${OLD_DB_NAME:-atlas}"
work="backups/atlas-upgrade-$(date -u +%Y%m%dT%H%M%SZ)"
mkdir -p "$work"
kiri volume inspect "$old_db" "$old_files" > /dev/null
if [ -n "$(kiri ps -q --filter "volume=$old_db")" ]; then
  echo "Stop the old stack first: a running database must not share its volume." >&2
  exit 1
fi

echo "1/4 Dumping the PostgreSQL 16 database (copy of the old volume)"
# Work on a copy: starting a server on the original would modify it.
kiri volume create "${old_db}_upgrade_copy" > /dev/null
kiri run --rm -v "$old_db":/from:ro -v "${old_db}_upgrade_copy":/to alpine:3.25 sh -c 'cp -a /from/. /to/'
kiri run -d --name wrenchio-upgrade-pg16 -v "${old_db}_upgrade_copy":/var/lib/postgresql/data postgres:16-alpine > /dev/null
trap 'kiri rm -f wrenchio-upgrade-pg16 > /dev/null 2>&1; kiri volume rm "${old_db}_upgrade_copy" > /dev/null 2>&1 || true' EXIT
until kiri exec wrenchio-upgrade-pg16 pg_isready -U "$old_user" -d "$old_name" > /dev/null 2>&1; do sleep 1; done
kiri exec wrenchio-upgrade-pg16 pg_dump -Fc -U "$old_user" "$old_name" > "$work/database.dump"

echo "2/4 Copying uploaded files"
kiri run --rm -v "$old_files":/from:ro alpine:3.25 tar -C /from --exclude=./.minio.sys -cf - . > "$work/files.tar"

echo "3/4 Restoring into PostgreSQL 19"
# The copy just made is plain, whatever passphrase the backups use.
BACKUP_PASSPHRASE_FILE= scripts/restore.sh "$work"

echo "4/4 Upgrading the schema"
kiri compose run --rm --build app bun server/db/migrate.ts
echo "Done. Set S3_BUCKET to the old bucket name (atlas-bucket unless you changed it), then: kiri compose up -d"
echo "The old volumes are untouched and the dump is kept in $work."
