-- Phase 8 support tables: calendar daily notes and journal lock/session state.

CREATE TABLE "journal_locks" (
    "user_id" UUID NOT NULL,
    "pin_hash" TEXT NOT NULL,
    "failed_attempts" INTEGER NOT NULL DEFAULT 0,
    "locked_until" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "journal_locks_pkey" PRIMARY KEY ("user_id")
);

CREATE TABLE "journal_lock_sessions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "token_hash" TEXT NOT NULL,
    "expires_at" TIMESTAMPTZ NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "journal_lock_sessions_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "calendar_daily_notes" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "local_date" DATE NOT NULL,
    "note" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "calendar_daily_notes_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "journal_lock_sessions_token_hash_key" ON "journal_lock_sessions"("token_hash");
CREATE INDEX "journal_lock_sessions_user_id_expires_at_idx" ON "journal_lock_sessions"("user_id", "expires_at");
CREATE INDEX "calendar_daily_notes_user_id_local_date_idx" ON "calendar_daily_notes"("user_id", "local_date");
CREATE UNIQUE INDEX "calendar_daily_notes_user_id_local_date_key" ON "calendar_daily_notes"("user_id", "local_date");

ALTER TABLE "journal_locks" ADD CONSTRAINT "journal_locks_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "journal_lock_sessions" ADD CONSTRAINT "journal_lock_sessions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "calendar_daily_notes" ADD CONSTRAINT "calendar_daily_notes_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

