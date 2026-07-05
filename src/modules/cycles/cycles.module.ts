import { Module } from '@nestjs/common';
import { DashboardModule } from '../dashboard/dashboard.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { CycleStatusCardProvider } from './dashboard/cycle-status.card-provider';
import { CyclesController } from './cycles.controller';
import { CyclesService } from './cycles.service';

/**
 * Cycles module — the menstrual tracker: period/symptom logging, prediction
 * engine (next period, fertile window, ovulation), calendar-view & stats APIs.
 * Implemented in Phase 5.
 */
@Module({
  imports: [DashboardModule, NotificationsModule],
  controllers: [CyclesController],
  providers: [CyclesService, CycleStatusCardProvider],
  exports: [CyclesService],
})
export class CyclesModule {}
