import { Module } from '@nestjs/common';

/**
 * Notifications module — the centralized, module-agnostic engine: category
 * registry, timezone-aware scheduling (BullMQ), preferences & quiet hours,
 * FCM + Web Push delivery channels, delivery logging. Implemented in Phase 4.
 */
@Module({})
export class NotificationsModule {}
