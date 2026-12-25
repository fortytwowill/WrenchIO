#!/usr/bin/env bash
# Backs up the database and the uploaded files of the running compose stack.
# Usage: scripts/backup.sh [target-directory]   (default ./backups)
# Set BACKUP_PASSPHRASE_FILE to encrypt both files with the passphrase on its first line.
set -euo pipefail
# The copy holds password hashes and every company's records: only this account may read it.
umask 077
cd "$(dirname "$0")/.."

# restore.sh uses the same settings.
# shortcut: `openssl enc` keeps the contents secret but does not detect tampering; move to a tool with
# authenticated encryption if backups are kept where others can change them.
cipher() { openssl enc "$@" -aes-256-cbc -pbkdf2 -iter 600000 -md sha256 -pass "file:$BACKUP_PASSPHRASE_FILE"; }
suffix=""
protect() { cat; }
plain() { cat "$1"; }
if [ -n "${BACKUP_PASSPHRASE_FILE:-}" ]; then
  [ -s "$BACKUP_PASSPHRASE_FILE" ] || { echo "No passphrase in $BACKUP_PASSPHRASE_FILE" >&2; exit 1; }
  suffix=".enc"
  protect() { cipher; }
  plain() { cipher -d -in "$1"; }
fi

target="${1:-backups}/$(date -u +%Y%m%dT%H%M%SZ)"
mkdir -p "$target"
kiri compose exec -T db sh -c 'pg_dump -Fc -U "$POSTGRES_USER" "$POSTGRES_DB"' | protect > "$target/database.dump$suffix"
kiri compose run --rm -T files-tool tar -C /data -cf - . | protect > "$target/files.tar$suffix"
# An empty or unreadable dump must not pass for a backup. pg_restore stops early, so drain the rest.
plain "$target/database.dump$suffix" | { kiri compose exec -T db pg_restore --list > /dev/null; status=$?; cat > /dev/null; exit "$status"; }
echo "Backup written to $target"
