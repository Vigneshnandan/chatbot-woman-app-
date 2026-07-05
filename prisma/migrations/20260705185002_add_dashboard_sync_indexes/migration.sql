-- CreateIndex
CREATE INDEX "daily_tips_is_active_category_idx" ON "daily_tips"("is_active", "category");

-- CreateIndex
CREATE INDEX "mood_logs_user_id_updated_at_idx" ON "mood_logs"("user_id", "updated_at");

-- CreateIndex
CREATE INDEX "period_logs_user_id_updated_at_idx" ON "period_logs"("user_id", "updated_at");

-- CreateIndex
CREATE INDEX "water_logs_user_id_updated_at_idx" ON "water_logs"("user_id", "updated_at");
