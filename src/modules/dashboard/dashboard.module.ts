import { Module } from '@nestjs/common';

/**
 * Dashboard module — module-agnostic card/widget aggregation. Each feature
 * module registers a DashboardCardProvider; this composes them in one response
 * with per-user caching. Implemented in Phase 7.
 */
@Module({})
export class DashboardModule {}
