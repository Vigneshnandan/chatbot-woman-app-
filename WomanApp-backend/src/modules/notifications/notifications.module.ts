import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { BuiltInCategoriesProvider } from './categories/built-in-categories.provider';
import { CategoryRegistryService } from './categories/category-registry.service';
import { NOTIFICATION_CATEGORIES } from './categories/notification-category.interface';
import { DeliveryLogController } from './delivery/delivery-log.controller';
import { ConsolePushAdapter } from './delivery/console-push.adapter';
import { DeliveryService } from './delivery/delivery.service';
import { FcmPushAdapter } from './delivery/fcm-push.adapter';
import { WebPushAdapter } from './delivery/web-push.adapter';
import { DevicesController } from './devices/devices.controller';
import { DevicesService } from './devices/devices.service';
import { NOTIFICATIONS_QUEUE } from './notifications.constants';
import { PreferencesController } from './preferences/preferences.controller';
import { PreferencesService } from './preferences/preferences.service';
import { NextFireCalculatorService } from './scheduling/next-fire-calculator.service';
import { NotificationSchedulerProcessor } from './scheduling/notification-scheduler.processor';
import { NotificationsService } from './scheduling/notifications.service';

/**
 * Notifications module — the centralized, module-agnostic engine: category
 * registry, timezone-aware scheduling (BullMQ), preferences & quiet hours,
 * FCM + Web Push delivery channels, delivery logging (Phase 4).
 *
 * Other modules depend on this one and inject {@link NotificationsService}
 * to call `.schedule() / .cancel() / .rescheduleForUser()` — see UsersModule
 * for the first consumer (timezone-change rescheduling).
 */
@Module({
  imports: [BullModule.registerQueue({ name: NOTIFICATIONS_QUEUE })],
  controllers: [
    PreferencesController,
    DevicesController,
    DeliveryLogController,
  ],
  providers: [
    BuiltInCategoriesProvider,
    // Nest has no built-in "multi" provider binding — this factory is the
    // idiomatic way to assemble a strategy array (mirrors DATA_EXPORTERS from
    // Phase 3). Later phases add their own category provider to `inject` here.
    {
      provide: NOTIFICATION_CATEGORIES,
      useFactory: (builtIn: BuiltInCategoriesProvider) => builtIn.categories,
      inject: [BuiltInCategoriesProvider],
    },
    CategoryRegistryService,
    NextFireCalculatorService,
    NotificationsService,
    NotificationSchedulerProcessor,
    PreferencesService,
    ConsolePushAdapter,
    FcmPushAdapter,
    WebPushAdapter,
    DeliveryService,
    DevicesService,
  ],
  exports: [NotificationsService],
})
export class NotificationsModule {}
