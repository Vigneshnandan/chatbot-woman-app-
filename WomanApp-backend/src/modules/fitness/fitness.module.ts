import { Module } from '@nestjs/common';
import { DashboardModule } from '../dashboard/dashboard.module';
import { FitnessSummaryCardProvider } from './dashboard/fitness-summary.card-provider';
import { FitnessController } from './fitness.controller';
import { FitnessService } from './fitness.service';

/**
 * Fitness module — manual exercise logging with MET-based calorie estimates,
 * manual daily step entry (wearable-import-ready `source`), and trends.
 * Implemented in Phase 9.
 */
@Module({
  imports: [DashboardModule],
  controllers: [FitnessController],
  providers: [FitnessService, FitnessSummaryCardProvider],
  exports: [FitnessService],
})
export class FitnessModule {}
