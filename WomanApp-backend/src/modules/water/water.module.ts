import { Module } from '@nestjs/common';
import { DashboardModule } from '../dashboard/dashboard.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { WaterTodayCardProvider } from './dashboard/water-today.card-provider';
import { WaterController } from './water.controller';
import { WaterGamificationService } from './gamification/water-gamification.service';
import { WaterService } from './water.service';

/**
 * Water module — hydration goal & logging, gamified streak companion,
 * chart-ready history, and default reminder scheduling. Implemented in Phase 6.
 */
@Module({
  imports: [DashboardModule, NotificationsModule],
  controllers: [WaterController],
  providers: [WaterService, WaterGamificationService, WaterTodayCardProvider],
  exports: [WaterService],
})
export class WaterModule {}
