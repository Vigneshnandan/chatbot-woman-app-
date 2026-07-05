-- Phase 9: user calorie goals and persisted non-diagnostic insights.

ALTER TABLE "user_profiles" ADD COLUMN "daily_calorie_goal" INTEGER;

CREATE TABLE "insights" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "type" TEXT NOT NULL,
    "statement" TEXT NOT NULL,
    "evidence_window" TEXT NOT NULL,
    "disclaimer" TEXT NOT NULL,
    "computed_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "insights_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "insights_user_id_type_key" ON "insights"("user_id", "type");
CREATE INDEX "insights_user_id_computed_at_idx" ON "insights"("user_id", "computed_at");

ALTER TABLE "insights" ADD CONSTRAINT "insights_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "user_profiles" ADD CONSTRAINT "user_profiles_daily_calorie_goal_check" CHECK ("daily_calorie_goal" IS NULL OR "daily_calorie_goal" BETWEEN 800 AND 6000);

