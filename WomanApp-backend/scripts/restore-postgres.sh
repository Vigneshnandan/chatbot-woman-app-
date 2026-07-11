#!/usr/bin/env bash
# Restores a pg_dump custom-format backup (see backup-postgres.sh) into a
# target database. Intended for both disaster recovery and periodic
# restore-drills (see docs/runbook-restore.md) — the target should normally
# be a *scratch* database, never the live one, unless you are knowingly
# performing an actual disaster-recovery restore.
#
# Usage:
#   DATABASE_URL=postgresql://user:pass@host:5432/target_db \
#     ./scripts/restore-postgres.sh ./backups/womanapp-20260101T000000Z.dump
set -euo pipefail

: "${DATABASE_URL:?DATABASE_URL is required — points at the TARGET database to restore into}"
dump_file="${1:?Usage: restore-postgres.sh <path-to-dump-file>}"

if [ ! -f "$dump_file" ]; then
  echo "[restore-postgres] No such file: ${dump_file}" >&2
  exit 1
fi

# Same Prisma-specific query param pg_restore doesn't understand — see backup-postgres.sh.
pg_restore_url="${DATABASE_URL%%\?*}"

echo "[restore-postgres] Restoring ${dump_file} into ${pg_restore_url%:*}:***@... ..."
# --clean drops existing objects first (so re-running against an
# already-restored scratch DB is idempotent) --if-exists silences the
# "does not exist" noise on a truly empty target; -1 wraps the whole
# restore in a single transaction, so a failure partway through leaves the
# target unchanged rather than half-restored.
pg_restore \
  --dbname="$pg_restore_url" \
  --clean --if-exists \
  --no-owner --no-privileges \
  --single-transaction \
  "$dump_file"

echo "[restore-postgres] Done."
