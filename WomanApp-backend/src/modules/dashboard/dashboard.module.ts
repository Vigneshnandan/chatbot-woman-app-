import { Module } from '@nestjs/common';
import { DiscoveryModule } from '@nestjs/core';
import { DashboardController } from './dashboard.controller';
import { DailyTipCardProvider } from './daily-tip.card-provider';
import { DashboardCacheService } from './dashboard-cache.service';
import { DashboardService } from './dashboard.service';

/**
 * Dashboard module — module-agnostic card/widget aggregation. Each feature
 * module registers a DashboardCardProvider; this composes them in one response
 * with per-user caching. Implemented in Phase 7.
 */
@Module({
  imports: [DiscoveryModule],
  controllers: [DashboardController],
  providers: [DashboardService, DashboardCacheService, DailyTipCardProvider],
  exports: [DashboardCacheService],
})
export class DashboardModule {}
