#!/usr/bin/env bash
# Backs up the database and the uploaded files of the running compose stack.
# Usage: scripts/backup.sh [target-directory]   (default ./backups)
set -euo pipefail
# The copy holds password hashes and every company's records: only this account may read it.
umask 077
cd "$(dirname "$0")/.."
target="${1:-backups}/$(date -u +%Y%m%dT%H%M%SZ)"
mkdir -p "$target"
kiri compose exec -T db sh -c 'pg_dump -Fc -U "$POSTGRES_USER" "$POSTGRES_DB"' > "$target/database.dump"
kiri compose run --rm -T files-tool tar -C /data -cf - . > "$target/files.tar"
# An empty or unreadable dump must not pass for a backup.
kiri compose exec -T db pg_restore --list < "$target/database.dump" > /dev/null
echo "Backup written to $target"
