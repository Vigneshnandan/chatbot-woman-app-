import { Module } from '@nestjs/common';
import { DashboardModule } from '../dashboard/dashboard.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { BeautyController } from './beauty.controller';
import { BeautyService } from './beauty.service';
import { BeautySummaryCardProvider } from './dashboard/beauty-summary.card-provider';

/**
 * Beauty Care module — user-defined skincare/haircare routines with ordered
 * steps, completion streaks, routine reminders, and product repurchase
 * reminders. Implemented in Phase 9.
 */
@Module({
  imports: [DashboardModule, NotificationsModule],
  controllers: [BeautyController],
  providers: [BeautyService, BeautySummaryCardProvider],
  exports: [BeautyService],
})
export class BeautyModule {}
