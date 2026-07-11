-- CreateExtension
CREATE EXTENSION IF NOT EXISTS "citext";

-- CreateEnum
CREATE TYPE "UserStatus" AS ENUM ('active', 'pending_deletion', 'deleted', 'suspended');

-- CreateEnum
CREATE TYPE "UnitSystem" AS ENUM ('metric', 'imperial');

-- CreateEnum
CREATE TYPE "LogSource" AS ENUM ('manual', 'sync', 'wearable');

-- CreateEnum
CREATE TYPE "FlowIntensity" AS ENUM ('light', 'medium', 'heavy', 'spotting');

-- CreateEnum
CREATE TYPE "MealType" AS ENUM ('breakfast', 'lunch', 'dinner', 'snack');

-- CreateEnum
CREATE TYPE "ExerciseIntensity" AS ENUM ('low', 'medium', 'high');

-- CreateEnum
CREATE TYPE "JournalEntryType" AS ENUM ('freeform', 'gratitude');

-- CreateEnum
CREATE TYPE "RoutineCategory" AS ENUM ('skincare', 'haircare');

-- CreateEnum
CREATE TYPE "QuietHoursPolicy" AS ENUM ('suppress', 'defer');

-- CreateEnum
CREATE TYPE "ScheduledNotificationStatus" AS ENUM ('pending', 'sent', 'cancelled', 'failed');

-- CreateEnum
CREATE TYPE "NotificationChannel" AS ENUM ('fcm', 'web_push', 'console');

-- CreateEnum
CREATE TYPE "NotificationDeliveryStatus" AS ENUM ('delivered', 'failed', 'suppressed_quiet_hours');

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "email" CITEXT NOT NULL,
    "password_hash" TEXT,
    "google_id" TEXT,
    "status" "UserStatus" NOT NULL DEFAULT 'active',
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,
    "deleted_at" TIMESTAMPTZ,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_profiles" (
    "user_id" UUID NOT NULL,
    "display_name" TEXT,
    "date_of_birth" DATE,
    "avg_cycle_length" INTEGER NOT NULL DEFAULT 28,
    "avg_period_length" INTEGER NOT NULL DEFAULT 5,
    "height_cm" DECIMAL(5,2),
    "weight_kg" DECIMAL(5,2),
    "timezone" TEXT NOT NULL DEFAULT 'UTC',
    "unit_system" "UnitSystem" NOT NULL DEFAULT 'metric',
    "locale" TEXT NOT NULL DEFAULT 'en-US',
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "user_profiles_pkey" PRIMARY KEY ("user_id")
);

-- CreateTable
CREATE TABLE "refresh_tokens" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "token_hash" TEXT NOT NULL,
    "device_info" JSONB,
    "family_id" UUID NOT NULL,
    "rotated_from_id" UUID,
    "expires_at" TIMESTAMPTZ NOT NULL,
    "revoked_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "refresh_tokens_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "roles" (
    "id" SERIAL NOT NULL,
    "name" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "roles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_roles" (
    "user_id" UUID NOT NULL,
    "role_id" INTEGER NOT NULL,
    "assigned_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_roles_pkey" PRIMARY KEY ("user_id","role_id")
);

-- CreateTable
CREATE TABLE "period_logs" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "client_generated_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "occurred_at" TIMESTAMPTZ NOT NULL,
    "end_date" TIMESTAMPTZ,
    "flow_intensity" "FlowIntensity" NOT NULL,
    "source" "LogSource" NOT NULL DEFAULT 'manual',
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,
    "deleted_at" TIMESTAMPTZ,

    CONSTRAINT "period_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "symptom_logs" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "client_generated_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "occurred_at" TIMESTAMPTZ NOT NULL,
    "tags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "source" "LogSource" NOT NULL DEFAULT 'manual',
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,
    "deleted_at" TIMESTAMPTZ,

    CONSTRAINT "symptom_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "water_logs" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "client_generated_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "occurred_at" TIMESTAMPTZ NOT NULL,
    "amount_ml" INTEGER NOT NULL,
    "source" "LogSource" NOT NULL DEFAULT 'manual',
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,
    "deleted_at" TIMESTAMPTZ,

    CONSTRAINT "water_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "mood_logs" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "client_generated_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "occurred_at" TIMESTAMPTZ NOT NULL,
    "score" INTEGER NOT NULL,
    "tags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "source" "LogSource" NOT NULL DEFAULT 'manual',
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,
    "deleted_at" TIMESTAMPTZ,

    CONSTRAINT "mood_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sleep_logs" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "client_generated_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "occurred_at" TIMESTAMPTZ NOT NULL,
    "bedtime" TIMESTAMPTZ NOT NULL,
    "wake_time" TIMESTAMPTZ NOT NULL,
    "quality" INTEGER NOT NULL,
    "duration_minutes" INTEGER,
    "source" "LogSource" NOT NULL DEFAULT 'manual',
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,
    "deleted_at" TIMESTAMPTZ,

    CONSTRAINT "sleep_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "meal_logs" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "client_generated_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "occurred_at" TIMESTAMPTZ NOT NULL,
    "meal_name" TEXT NOT NULL,
    "calories" INTEGER NOT NULL,
    "protein_g" DECIMAL(6,2),
    "carbs_g" DECIMAL(6,2),
    "fat_g" DECIMAL(6,2),
    "meal_type" "MealType" NOT NULL,
    "source" "LogSource" NOT NULL DEFAULT 'manual',
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,
    "deleted_at" TIMESTAMPTZ,

    CONSTRAINT "meal_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "weight_logs" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "client_generated_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "occurred_at" TIMESTAMPTZ NOT NULL,
    "weight_kg" DECIMAL(5,2) NOT NULL,
    "source" "LogSource" NOT NULL DEFAULT 'manual',
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,
    "deleted_at" TIMESTAMPTZ,

    CONSTRAINT "weight_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "exercise_logs" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "client_generated_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "occurred_at" TIMESTAMPTZ NOT NULL,
    "type" TEXT NOT NULL,
    "duration_minutes" INTEGER NOT NULL,
    "intensity" "ExerciseIntensity" NOT NULL,
    "calories_burned" INTEGER,
    "source" "LogSource" NOT NULL DEFAULT 'manual',
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,
    "deleted_at" TIMESTAMPTZ,

    CONSTRAINT "exercise_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "step_logs" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "client_generated_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "occurred_at" TIMESTAMPTZ NOT NULL,
    "steps" INTEGER NOT NULL,
    "source" "LogSource" NOT NULL DEFAULT 'manual',
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,
    "deleted_at" TIMESTAMPTZ,

    CONSTRAINT "step_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "journal_entries" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "client_generated_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "occurred_at" TIMESTAMPTZ NOT NULL,
    "entry_type" "JournalEntryType" NOT NULL,
    "content" TEXT,
    "gratitude_items" JSONB,
    "mood_tag" TEXT,
    "photo_key" TEXT,
    "source" "LogSource" NOT NULL DEFAULT 'manual',
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,
    "deleted_at" TIMESTAMPTZ,

    CONSTRAINT "journal_entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "beauty_routines" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "client_generated_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "category" "RoutineCategory" NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "source" "LogSource" NOT NULL DEFAULT 'manual',
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,
    "deleted_at" TIMESTAMPTZ,

    CONSTRAINT "beauty_routines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "routine_steps" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "client_generated_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "routine_id" UUID NOT NULL,
    "step_order" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "instructions" TEXT,
    "source" "LogSource" NOT NULL DEFAULT 'manual',
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,
    "deleted_at" TIMESTAMPTZ,

    CONSTRAINT "routine_steps_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "routine_completions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "client_generated_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "routine_id" UUID NOT NULL,
    "occurred_at" TIMESTAMPTZ NOT NULL,
    "source" "LogSource" NOT NULL DEFAULT 'manual',
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,
    "deleted_at" TIMESTAMPTZ,

    CONSTRAINT "routine_completions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "product_purchases" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "client_generated_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "product_name" TEXT NOT NULL,
    "occurred_at" TIMESTAMPTZ NOT NULL,
    "estimated_duration_days" INTEGER NOT NULL,
    "source" "LogSource" NOT NULL DEFAULT 'manual',
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,
    "deleted_at" TIMESTAMPTZ,

    CONSTRAINT "product_purchases_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "calendar_events" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "client_generated_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "start_at" TIMESTAMPTZ NOT NULL,
    "end_at" TIMESTAMPTZ,
    "all_day" BOOLEAN NOT NULL DEFAULT false,
    "recurrence_rule" TEXT,
    "reminder_offsets_minutes" INTEGER[] DEFAULT ARRAY[]::INTEGER[],
    "source" "LogSource" NOT NULL DEFAULT 'manual',
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,
    "deleted_at" TIMESTAMPTZ,

    CONSTRAINT "calendar_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notification_preferences" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "category" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "frequency_minutes" INTEGER,
    "quiet_hours_start" TEXT NOT NULL DEFAULT '22:00',
    "quiet_hours_end" TEXT NOT NULL DEFAULT '07:00',
    "quiet_hours_policy" "QuietHoursPolicy" NOT NULL DEFAULT 'suppress',
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "notification_preferences_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "scheduled_notifications" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "category" TEXT NOT NULL,
    "scheduled_local_time" TEXT,
    "timezone_at_schedule" TEXT NOT NULL,
    "next_fire_at" TIMESTAMPTZ NOT NULL,
    "recurrence" TEXT,
    "payload" JSONB,
    "status" "ScheduledNotificationStatus" NOT NULL DEFAULT 'pending',
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "scheduled_notifications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notification_delivery_log" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "scheduled_notification_id" UUID,
    "category" TEXT NOT NULL,
    "channel" "NotificationChannel" NOT NULL,
    "delivered_at" TIMESTAMPTZ,
    "opened_at" TIMESTAMPTZ,
    "status" "NotificationDeliveryStatus" NOT NULL,
    "error_message" TEXT,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notification_delivery_log_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "daily_tips" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "slug" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "category" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "daily_tips_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_streaks" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "module" TEXT NOT NULL,
    "current_streak" INTEGER NOT NULL DEFAULT 0,
    "longest_streak" INTEGER NOT NULL DEFAULT 0,
    "last_logged_date" DATE,
    "gamification_stage" TEXT NOT NULL DEFAULT 'seed',
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "user_streaks_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE UNIQUE INDEX "users_google_id_key" ON "users"("google_id");

-- CreateIndex
CREATE UNIQUE INDEX "refresh_tokens_token_hash_key" ON "refresh_tokens"("token_hash");

-- CreateIndex
CREATE UNIQUE INDEX "refresh_tokens_rotated_from_id_key" ON "refresh_tokens"("rotated_from_id");

-- CreateIndex
CREATE INDEX "refresh_tokens_user_id_idx" ON "refresh_tokens"("user_id");

-- CreateIndex
CREATE INDEX "refresh_tokens_family_id_idx" ON "refresh_tokens"("family_id");

-- CreateIndex
CREATE UNIQUE INDEX "roles_name_key" ON "roles"("name");

-- CreateIndex
CREATE INDEX "period_logs_user_id_occurred_at_idx" ON "period_logs"("user_id", "occurred_at");

-- CreateIndex
CREATE UNIQUE INDEX "period_logs_user_id_client_generated_id_key" ON "period_logs"("user_id", "client_generated_id");

-- CreateIndex
CREATE INDEX "symptom_logs_user_id_occurred_at_idx" ON "symptom_logs"("user_id", "occurred_at");

-- CreateIndex
CREATE UNIQUE INDEX "symptom_logs_user_id_client_generated_id_key" ON "symptom_logs"("user_id", "client_generated_id");

-- CreateIndex
CREATE INDEX "water_logs_user_id_occurred_at_idx" ON "water_logs"("user_id", "occurred_at");

-- CreateIndex
CREATE UNIQUE INDEX "water_logs_user_id_client_generated_id_key" ON "water_logs"("user_id", "client_generated_id");

-- CreateIndex
CREATE INDEX "mood_logs_user_id_occurred_at_idx" ON "mood_logs"("user_id", "occurred_at");

-- CreateIndex
CREATE UNIQUE INDEX "mood_logs_user_id_client_generated_id_key" ON "mood_logs"("user_id", "client_generated_id");

-- CreateIndex
CREATE INDEX "sleep_logs_user_id_occurred_at_idx" ON "sleep_logs"("user_id", "occurred_at");

-- CreateIndex
CREATE UNIQUE INDEX "sleep_logs_user_id_client_generated_id_key" ON "sleep_logs"("user_id", "client_generated_id");

-- CreateIndex
CREATE INDEX "meal_logs_user_id_occurred_at_idx" ON "meal_logs"("user_id", "occurred_at");

-- CreateIndex
CREATE UNIQUE INDEX "meal_logs_user_id_client_generated_id_key" ON "meal_logs"("user_id", "client_generated_id");

-- CreateIndex
CREATE INDEX "weight_logs_user_id_occurred_at_idx" ON "weight_logs"("user_id", "occurred_at");

-- CreateIndex
CREATE UNIQUE INDEX "weight_logs_user_id_client_generated_id_key" ON "weight_logs"("user_id", "client_generated_id");

-- CreateIndex
CREATE INDEX "exercise_logs_user_id_occurred_at_idx" ON "exercise_logs"("user_id", "occurred_at");

-- CreateIndex
CREATE UNIQUE INDEX "exercise_logs_user_id_client_generated_id_key" ON "exercise_logs"("user_id", "client_generated_id");

-- CreateIndex
CREATE INDEX "step_logs_user_id_occurred_at_idx" ON "step_logs"("user_id", "occurred_at");

-- CreateIndex
CREATE UNIQUE INDEX "step_logs_user_id_client_generated_id_key" ON "step_logs"("user_id", "client_generated_id");

-- CreateIndex
CREATE INDEX "journal_entries_user_id_occurred_at_idx" ON "journal_entries"("user_id", "occurred_at");

-- CreateIndex
CREATE UNIQUE INDEX "journal_entries_user_id_client_generated_id_key" ON "journal_entries"("user_id", "client_generated_id");

-- CreateIndex
CREATE INDEX "beauty_routines_user_id_idx" ON "beauty_routines"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "beauty_routines_user_id_client_generated_id_key" ON "beauty_routines"("user_id", "client_generated_id");

-- CreateIndex
CREATE INDEX "routine_steps_user_id_idx" ON "routine_steps"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "routine_steps_user_id_client_generated_id_key" ON "routine_steps"("user_id", "client_generated_id");

-- CreateIndex
CREATE UNIQUE INDEX "routine_steps_routine_id_step_order_key" ON "routine_steps"("routine_id", "step_order");

-- CreateIndex
CREATE INDEX "routine_completions_user_id_occurred_at_idx" ON "routine_completions"("user_id", "occurred_at");

-- CreateIndex
CREATE UNIQUE INDEX "routine_completions_user_id_client_generated_id_key" ON "routine_completions"("user_id", "client_generated_id");

-- CreateIndex
CREATE INDEX "product_purchases_user_id_occurred_at_idx" ON "product_purchases"("user_id", "occurred_at");

-- CreateIndex
CREATE UNIQUE INDEX "product_purchases_user_id_client_generated_id_key" ON "product_purchases"("user_id", "client_generated_id");

-- CreateIndex
CREATE INDEX "calendar_events_user_id_start_at_idx" ON "calendar_events"("user_id", "start_at");

-- CreateIndex
CREATE UNIQUE INDEX "calendar_events_user_id_client_generated_id_key" ON "calendar_events"("user_id", "client_generated_id");

-- CreateIndex
CREATE UNIQUE INDEX "notification_preferences_user_id_category_key" ON "notification_preferences"("user_id", "category");

-- CreateIndex
CREATE INDEX "scheduled_notifications_user_id_idx" ON "scheduled_notifications"("user_id");

-- CreateIndex
CREATE INDEX "scheduled_notifications_next_fire_at_idx" ON "scheduled_notifications"("next_fire_at");

-- CreateIndex
CREATE INDEX "scheduled_notifications_user_id_category_idx" ON "scheduled_notifications"("user_id", "category");

-- CreateIndex
CREATE INDEX "notification_delivery_log_user_id_created_at_idx" ON "notification_delivery_log"("user_id", "created_at");

-- CreateIndex
CREATE INDEX "notification_delivery_log_scheduled_notification_id_idx" ON "notification_delivery_log"("scheduled_notification_id");

-- CreateIndex
CREATE UNIQUE INDEX "daily_tips_slug_key" ON "daily_tips"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "user_streaks_user_id_module_key" ON "user_streaks"("user_id", "module");

-- AddForeignKey
ALTER TABLE "user_profiles" ADD CONSTRAINT "user_profiles_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "refresh_tokens" ADD CONSTRAINT "refresh_tokens_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "refresh_tokens" ADD CONSTRAINT "refresh_tokens_rotated_from_id_fkey" FOREIGN KEY ("rotated_from_id") REFERENCES "refresh_tokens"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_roles" ADD CONSTRAINT "user_roles_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_roles" ADD CONSTRAINT "user_roles_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "roles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "period_logs" ADD CONSTRAINT "period_logs_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "symptom_logs" ADD CONSTRAINT "symptom_logs_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "water_logs" ADD CONSTRAINT "water_logs_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mood_logs" ADD CONSTRAINT "mood_logs_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sleep_logs" ADD CONSTRAINT "sleep_logs_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "meal_logs" ADD CONSTRAINT "meal_logs_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "weight_logs" ADD CONSTRAINT "weight_logs_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "exercise_logs" ADD CONSTRAINT "exercise_logs_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "step_logs" ADD CONSTRAINT "step_logs_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "journal_entries" ADD CONSTRAINT "journal_entries_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "beauty_routines" ADD CONSTRAINT "beauty_routines_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "routine_steps" ADD CONSTRAINT "routine_steps_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "routine_steps" ADD CONSTRAINT "routine_steps_routine_id_fkey" FOREIGN KEY ("routine_id") REFERENCES "beauty_routines"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "routine_completions" ADD CONSTRAINT "routine_completions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "routine_completions" ADD CONSTRAINT "routine_completions_routine_id_fkey" FOREIGN KEY ("routine_id") REFERENCES "beauty_routines"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_purchases" ADD CONSTRAINT "product_purchases_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "calendar_events" ADD CONSTRAINT "calendar_events_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notification_preferences" ADD CONSTRAINT "notification_preferences_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "scheduled_notifications" ADD CONSTRAINT "scheduled_notifications_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notification_delivery_log" ADD CONSTRAINT "notification_delivery_log_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notification_delivery_log" ADD CONSTRAINT "notification_delivery_log_scheduled_notification_id_fkey" FOREIGN KEY ("scheduled_notification_id") REFERENCES "scheduled_notifications"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_streaks" ADD CONSTRAINT "user_streaks_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- CheckConstraints
-- Prisma has no native `@check` attribute (as of this schema's Prisma
-- version), so numeric-range and cross-column constraints are appended here
-- by hand. Categorical constraints are enforced by the native Postgres enum
-- types created above instead. See docs/data-model.md §5 for the full table.

-- user_profiles: bound the prediction engine's rolling-average inputs to a
-- sane physiological range.
ALTER TABLE "user_profiles" ADD CONSTRAINT "user_profiles_avg_cycle_length_check" CHECK ("avg_cycle_length" BETWEEN 10 AND 90);
ALTER TABLE "user_profiles" ADD CONSTRAINT "user_profiles_avg_period_length_check" CHECK ("avg_period_length" BETWEEN 1 AND 15);

-- mood_logs / sleep_logs: fixed 1-5 UI scales.
ALTER TABLE "mood_logs" ADD CONSTRAINT "mood_logs_score_check" CHECK ("score" BETWEEN 1 AND 5);
ALTER TABLE "sleep_logs" ADD CONSTRAINT "sleep_logs_quality_check" CHECK ("quality" BETWEEN 1 AND 5);

-- sleep_logs: both are absolute UTC instants, so this holds across midnight/DST.
ALTER TABLE "sleep_logs" ADD CONSTRAINT "sleep_logs_wake_after_bedtime_check" CHECK ("wake_time" > "bedtime");

-- Positive-quantity guards: a zero/negative log is meaningless.
ALTER TABLE "water_logs" ADD CONSTRAINT "water_logs_amount_ml_check" CHECK ("amount_ml" > 0);
ALTER TABLE "weight_logs" ADD CONSTRAINT "weight_logs_weight_kg_check" CHECK ("weight_kg" > 0);
ALTER TABLE "meal_logs" ADD CONSTRAINT "meal_logs_calories_check" CHECK ("calories" >= 0);
ALTER TABLE "exercise_logs" ADD CONSTRAINT "exercise_logs_duration_minutes_check" CHECK ("duration_minutes" > 0);
ALTER TABLE "product_purchases" ADD CONSTRAINT "product_purchases_estimated_duration_days_check" CHECK ("estimated_duration_days" > 0);

-- period_logs / calendar_events: an end can't precede its own start.
ALTER TABLE "period_logs" ADD CONSTRAINT "period_logs_end_after_start_check" CHECK ("end_date" IS NULL OR "end_date" >= "occurred_at");
ALTER TABLE "calendar_events" ADD CONSTRAINT "calendar_events_end_after_start_check" CHECK ("end_at" IS NULL OR "end_at" > "start_at");
