import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { NotificationsModule } from '../notifications/notifications.module';
import { AccountLifecycleService } from './account-lifecycle.service';
import { AccountDataExporter } from './export/account-data-exporter';
import { DATA_EXPORTERS } from './export/data-exporter.interface';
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
 * blocking the profile update itself.
 */
@Module({
  imports: [
    BullModule.registerQueue(
      { name: 'account-purge' },
      { name: 'data-export' },
    ),
    NotificationsModule,
  ],
  controllers: [UsersController],
  providers: [
    UsersService,
    AccountLifecycleService,
    AccountDataExporter,
    AccountPurgeProcessor,
    DataExportProcessor,
    // Nest has no built-in "multi" provider binding (unlike Angular) — this
    // factory is the idiomatic way to assemble a strategy array. Later
    // phases add their own exporter class to the `inject` list here.
    {
      provide: DATA_EXPORTERS,
      useFactory: (accountExporter: AccountDataExporter) => [accountExporter],
      inject: [AccountDataExporter],
    },
  ],
})
export class UsersModule {}
