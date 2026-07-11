import { Module } from '@nestjs/common';
import { DashboardModule } from '../dashboard/dashboard.module';
import { CyclesModule } from '../cycles/cycles.module';
import { WaterModule } from '../water/water.module';
import { SyncController } from './sync.controller';
import { SyncService } from './sync.service';

/**
 * Sync module — batched, idempotent offline-sync write endpoint (207-style
 * per-item results) and a change-cursor pull endpoint for multi-device
 * consistency. Implemented in Phase 7.
 */
@Module({
  imports: [DashboardModule, CyclesModule, WaterModule],
  controllers: [SyncController],
  providers: [SyncService],
})
export class SyncModule {}
