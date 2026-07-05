import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { DashboardModule } from '../dashboard/dashboard.module';
import { InsightsCardProvider } from './dashboard/insights.card-provider';
import { INSIGHTS_QUEUE } from './insights.constants';
import { InsightsController } from './insights.controller';
import { InsightsProcessor } from './insights.processor';
import { InsightsService } from './insights.service';

/**
 * Insights module — nightly, non-diagnostic cross-module correlation jobs
 * (mood vs cycle phase, steps vs mood, etc.) computed once data thresholds are
 * met, stored and surfaced with disclaimers. Implemented in Phase 9.
 */
@Module({
  imports: [
    BullModule.registerQueue({ name: INSIGHTS_QUEUE }),
    DashboardModule,
  ],
  controllers: [InsightsController],
  providers: [InsightsService, InsightsProcessor, InsightsCardProvider],
  exports: [InsightsService],
})
export class InsightsModule {}
