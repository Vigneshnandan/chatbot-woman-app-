import { Module } from '@nestjs/common';

/**
 * Insights module — nightly, non-diagnostic cross-module correlation jobs
 * (mood vs cycle phase, steps vs mood, etc.) computed once data thresholds are
 * met, stored and surfaced with disclaimers. Implemented in Phase 9.
 */
@Module({})
export class InsightsModule {}
