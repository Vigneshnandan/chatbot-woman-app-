import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { ChatbotDataExporter } from '../chatbot/export/chatbot-data-exporter';
import { JournalModule } from '../journal/journal.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { AccountLifecycleService } from './account-lifecycle.service';
import { AccountDataExporter } from './export/account-data-exporter';
import { BeautyDataExporter } from './export/beauty-data-exporter';
import { CalendarDataExporter } from './export/calendar-data-exporter';
import { CyclesDataExporter } from './export/cycles-data-exporter';
import { DATA_EXPORTERS } from './export/data-exporter.interface';
import { DietDataExporter } from './export/diet-data-exporter';
import { FitnessDataExporter } from './export/fitness-data-exporter';
import { InsightsDataExporter } from './export/insights-data-exporter';
import { JournalDataExporter } from './export/journal-data-exporter';
import { MoodSleepDataExporter } from './export/mood-sleep-data-exporter';
import { NotificationsDataExporter } from './export/notifications-data-exporter';
import { WaterDataExporter } from './export/water-data-exporter';
import { AccountPurgeProcessor } from './processors/account-purge.processor';
import { DataExportProcessor } from './processors/data-export.processor';
import { UsersController } from './users.controller';
import { UsersService } from './users.service';

/**
 * Users module — shared user profile (the single account/data model everything
 * writes to): display name, DOB, avg cycle/period length, timezone, unit
 * system, data export & self-service deletion (Phase 3).
 *
 * Depends on NotificationsModule so a profile timezone change can trigger
 * `notificationsService.rescheduleForUser()` (Phase 4) — best-effort, never
 * blocking the profile update itself. Depends on JournalModule so the export
 * job can reuse `JournalLockService` to gate journal content on a valid
 * unlock token (Phase 10) — see `export/journal-data-exporter.ts`.
 */
@Module({
  imports: [
    BullModule.registerQueue(
      { name: 'account-purge' },
      { name: 'data-export' },
    ),
    NotificationsModule,
    JournalModule,
  ],
  controllers: [UsersController],
  providers: [
    UsersService,
    AccountLifecycleService,
    AccountDataExporter,
    CyclesDataExporter,
    WaterDataExporter,
    MoodSleepDataExporter,
    DietDataExporter,
    FitnessDataExporter,
    BeautyDataExporter,
    CalendarDataExporter,
    NotificationsDataExporter,
    InsightsDataExporter,
    JournalDataExporter,
    ChatbotDataExporter,
    AccountPurgeProcessor,
    DataExportProcessor,
    // Nest has no built-in "multi" provider binding (unlike Angular) — this
    // factory is the idiomatic way to assemble a strategy array. Adding a new
    // exporter means: register its class above, add it to this inject list.
    {
      provide: DATA_EXPORTERS,
      useFactory: (
        account: AccountDataExporter,
        cycles: CyclesDataExporter,
        water: WaterDataExporter,
        moodSleep: MoodSleepDataExporter,
        diet: DietDataExporter,
        fitness: FitnessDataExporter,
        beauty: BeautyDataExporter,
        calendar: CalendarDataExporter,
        notifications: NotificationsDataExporter,
        insights: InsightsDataExporter,
        journal: JournalDataExporter,
        chatbot: ChatbotDataExporter,
      ) => [
        account,
        cycles,
        water,
        moodSleep,
        diet,
        fitness,
        beauty,
        calendar,
        notifications,
        insights,
        journal,
        chatbot,
      ],
      inject: [
        AccountDataExporter,
        CyclesDataExporter,
        WaterDataExporter,
        MoodSleepDataExporter,
        DietDataExporter,
        FitnessDataExporter,
        BeautyDataExporter,
        CalendarDataExporter,
        NotificationsDataExporter,
        InsightsDataExporter,
        JournalDataExporter,
        ChatbotDataExporter,
      ],
    },
  ],
})
export class UsersModule {}
