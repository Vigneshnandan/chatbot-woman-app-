#!/usr/bin/env bash
# Logical (pg_dump) backup of the application Postgres database.
#
# Works against DATABASE_URL as-is — no assumption about where Postgres runs
# (docker-compose locally, a VM, or a managed service you also want a
# portable, provider-independent backup of alongside its own native
# snapshots/PITR). Uses the custom `-Fc` format: compressed, and restorable
# selectively/in parallel via `pg_restore` (see docs/runbook-restore.md) —
# unlike a plain SQL dump, it's not just a linear script of statements.
#
# Usage:
#   DATABASE_URL=postgresql://user:pass@host:5432/db ./scripts/backup-postgres.sh
#
# Env vars:
#   DATABASE_URL      (required) same connection string the app itself uses.
#   BACKUP_DIR        (optional) where dumps are written. Default: ./backups
#   BACKUP_RETENTION_DAYS (optional) delete local dumps older than this many
#                     days after a successful backup. Default: 14. Set to 0
#                     to disable cleanup (e.g. when a separate process
#                     uploads dumps elsewhere before they'd be pruned).
set -euo pipefail

: "${DATABASE_URL:?DATABASE_URL is required — same connection string the app uses}"
BACKUP_DIR="${BACKUP_DIR:-./backups}"
BACKUP_RETENTION_DAYS="${BACKUP_RETENTION_DAYS:-14}"

mkdir -p "$BACKUP_DIR"

timestamp="$(date -u +%Y%m%dT%H%M%SZ)"
dump_file="$BACKUP_DIR/womanapp-${timestamp}.dump"

# Prisma's DATABASE_URL carries a `?schema=public` query param that pg_dump
# doesn't understand ("invalid URI query parameter"). It's not needed here —
# pg_dump backs up every schema in the database by default — so strip it
# rather than require a second, pg_dump-specific connection string.
pg_dump_url="${DATABASE_URL%%\?*}"

echo "[backup-postgres] Dumping to ${dump_file} ..."
pg_dump "$pg_dump_url" --format=custom --compress=9 --file="$dump_file"

size="$(du -h "$dump_file" | cut -f1)"
echo "[backup-postgres] Wrote ${dump_file} (${size})."

if [ "$BACKUP_RETENTION_DAYS" -gt 0 ]; then
  echo "[backup-postgres] Pruning local dumps older than ${BACKUP_RETENTION_DAYS} days ..."
  find "$BACKUP_DIR" -name 'womanapp-*.dump' -type f -mtime "+${BACKUP_RETENTION_DAYS}" -print -delete
fi

echo "[backup-postgres] Done."
