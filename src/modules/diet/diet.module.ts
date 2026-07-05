import { Module } from '@nestjs/common';
import { DashboardModule } from '../dashboard/dashboard.module';
import { DietTodayCardProvider } from './dashboard/diet-today.card-provider';
import { DietController } from './diet.controller';
import { DietService } from './diet.service';

/**
 * Diet module — manual meal logging vs calorie goal, weight tracking, BMI
 * (non-diagnostic), and a diet summary card. No food DB/barcode by PRD.
 * Implemented in Phase 9.
 */
@Module({
  imports: [DashboardModule],
  controllers: [DietController],
  providers: [DietService, DietTodayCardProvider],
  exports: [DietService],
})
export class DietModule {}
