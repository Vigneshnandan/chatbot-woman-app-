import { Module } from '@nestjs/common';
import { DashboardModule } from '../dashboard/dashboard.module';
import { MoodTodayCardProvider } from './dashboard/mood-today.card-provider';
import { SleepLastNightCardProvider } from './dashboard/sleep-last-night.card-provider';
import { MoodController } from './mood.controller';
import { MoodSleepService } from './mood-sleep.service';
import { SleepController } from './sleep.controller';

/**
 * Mood & Sleep module — daily mood (1–5 + tags) and sleep (bedtime/wake/quality
 * with server-side duration) logging, both offline-sync enabled, plus trend
 * endpoints and dashboard cards. Implemented in Phase 8.
 */
@Module({
  imports: [DashboardModule],
  controllers: [MoodController, SleepController],
  providers: [
    MoodSleepService,
    MoodTodayCardProvider,
    SleepLastNightCardProvider,
  ],
  exports: [MoodSleepService],
})
export class MoodSleepModule {}
