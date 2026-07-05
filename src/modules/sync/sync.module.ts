import { Module } from '@nestjs/common';

/**
 * Sync module — batched, idempotent offline-sync write endpoint (207-style
 * per-item results) and a change-cursor pull endpoint for multi-device
 * consistency. Implemented in Phase 7.
 */
@Module({})
export class SyncModule {}
