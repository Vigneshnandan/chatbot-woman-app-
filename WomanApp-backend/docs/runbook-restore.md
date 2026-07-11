# Runbook: Postgres Backup & Restore

This is the disaster-recovery procedure for the application database, and
the periodic **restore drill** you should actually run (not just read) on a
schedule — a backup you've never restored is unverified. The exact steps
below were run end-to-end while writing this runbook (see §4).

---

## 1. Automated backups

`scripts/backup-postgres.sh` runs `pg_dump` in the `-Fc` (custom, compressed)
format against `DATABASE_URL` — the same connection string the app itself
uses. Custom format is restorable selectively and in parallel via
`pg_restore` (§3), unlike a plain SQL dump.

```bash
DATABASE_URL=postgresql://user:pass@host:5432/dbname \
  BACKUP_DIR=./backups \
  BACKUP_RETENTION_DAYS=14 \
  ./scripts/backup-postgres.sh
```

**Scheduled automation**: `.github/workflows/backup.yml` runs this daily
(03:00 UTC cron, plus an on-demand `workflow_dispatch` trigger) against
whatever `DATABASE_URL` secret is configured for the `production`
environment, uploading the resulting dump as a build artifact.

Build artifacts are a **demonstration target**, not a real backup store —
they have GitHub's own retention limits and aren't meant for long-term
disaster recovery. For a real production database, replace the final
"Upload dump as a build artifact" step with an upload to durable, versioned
storage you control (`aws s3 cp`, `gsutil cp`, Azure Blob, etc.) once those
credentials are configured as repository secrets.

**If you're on a managed Postgres** (RDS, Cloud SQL, etc.): enable the
provider's own automated snapshots / point-in-time recovery as your
*primary* recovery mechanism — it's more complete (WAL-based PITR) than a
periodic logical dump can be. This script is still worth running
alongside it: a portable, provider-independent copy is useful for migrating
providers, local restore drills, and defense in depth if the managed
service's own backup system ever has an incident of its own.

## 2. Prerequisites

- `pg_dump` / `pg_restore` matching (or newer than) the server's major
  version — for this project, Postgres 16 client tools. If you don't have
  them installed locally, run them via the official image instead:
  ```bash
  docker run --rm -v "$(pwd)/scripts:/scripts" -v "$(pwd)/backups:/backups" \
    -e DATABASE_URL="postgresql://...same-network-reachable-host.../db" \
    --network <your-postgres-container's-network> \
    postgres:16 bash /scripts/backup-postgres.sh
  ```
- Network access from wherever the script runs to the Postgres host.

## 3. Restore procedure

**Always restore into a scratch/throwaway database first** — never `psql`
straight into a live one as your first move, even during a real incident.
Confirm the restored data looks right, *then* point traffic at it (or copy
it over) deliberately.

```bash
# 1. Stand up (or reuse) a target database to restore into.
#    For a genuine DR scenario this is the *replacement* production database;
#    for a routine drill, any disposable scratch database.

# 2. Run the restore:
DATABASE_URL=postgresql://user:pass@host:5432/target_db \
  ./scripts/restore-postgres.sh ./backups/womanapp-<timestamp>.dump
```

`restore-postgres.sh` uses `pg_restore --clean --if-exists --single-transaction`:
`--clean --if-exists` makes re-running the restore against an
already-populated scratch database idempotent (existing objects are dropped
first, silently, rather than erroring); `--single-transaction` means a
failure partway through leaves the target database completely unchanged
rather than half-restored.

**Then, before considering the restore complete:**

1. Run `npx prisma migrate deploy` against the restored database — the dump
   only contains data as of backup time; any migrations that landed *after*
   that backup still need to be (re-)applied. `migrate deploy` is safe to
   run against an already-up-to-date-or-ahead schema — it only applies
   pending migrations, in order, and no-ops if there are none.
2. Point the application's `DATABASE_URL` at the restored database and
   verify `/ready` reports Postgres `up`.
3. Spot-check a few tables' row counts against what you expect, and (if
   this is a real incident, not a drill) check `audit_logs` for the most
   recent entries to gauge exactly how much data — if any — was lost
   between the backup and the incident.

## 4. This procedure, actually tested

Run while writing this document, against the local docker-compose Postgres:

1. Inserted a distinctive marker row (`restore-drill-marker@example.com`)
   into `users` alongside the existing seeded data (1 role, 31 daily tips).
2. Ran `backup-postgres.sh` — produced a ~94 KB `.dump` file, confirmed the
   Prisma-specific `?schema=public` query parameter needed stripping first
   (`pg_dump`/`pg_restore` don't understand it; fixed in both scripts).
3. Started a **completely separate, empty** scratch Postgres container
   (different container, different database, same Docker network).
4. Ran `restore-postgres.sh` against it, pointed at the dump from step 2.
5. Verified: `users` / `roles` / `daily_tips` row counts in the restored
   database matched the source exactly (1 / 1 / 31), and the marker row's
   exact email and status came through correctly.
6. Cleaned up: removed the marker row from the source database and tore
   down the scratch container.

This is not a hypothetical procedure — the exact commands in §1 and §3
are what produced a verified, correct restore.
