import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { APP_FILTER, APP_GUARD, Reflector } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { LoggerModule } from 'nestjs-pino';

import { AppConfigModule } from './config/app-config.module';
import {
  AUTH_THROTTLER,
  AUTH_THROTTLE_METADATA_KEY,
  CHATBOT_THROTTLER,
  CHATBOT_THROTTLE_METADATA_KEY,
} from './common/constants';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';
import { buildLoggerParams } from './common/logger/logger.config';
import { RequestIdMiddleware } from './common/middleware/request-id.middleware';
import { PrismaModule } from './infra/prisma/prisma.module';
import { RedisModule } from './infra/redis/redis.module';
import { RedisService } from './infra/redis/redis.service';
import { RedisThrottlerStorage } from './infra/throttler/redis-throttler-storage.service';
import { QueueModule } from './infra/queue/queue.module';
import { AuditLogModule } from './infra/audit/audit-log.module';
import { MetricsModule } from './infra/metrics/metrics.module';
import { MetricsMiddleware } from './infra/metrics/metrics.middleware';
import { HealthModule } from './health/health.module';

// Feature modules (auth/users implemented in Phase 3; the rest are
// placeholders — see each module's doc for its target phase).
import { AuthModule } from './modules/auth/auth.module';
import { UsersModule } from './modules/users/users.module';
import { CyclesModule } from './modules/cycles/cycles.module';
import { WaterModule } from './modules/water/water.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { DashboardModule } from './modules/dashboard/dashboard.module';
import { CalendarModule } from './modules/calendar/calendar.module';
import { JournalModule } from './modules/journal/journal.module';
import { MoodSleepModule } from './modules/mood-sleep/mood-sleep.module';
import { DietModule } from './modules/diet/diet.module';
import { FitnessModule } from './modules/fitness/fitness.module';
import { BeautyModule } from './modules/beauty/beauty.module';
import { InsightsModule } from './modules/insights/insights.module';
import { SyncModule } from './modules/sync/sync.module';
import { ChatbotModule } from './modules/chatbot/chatbot.module';

@Module({
  imports: [
    // Config first — everything else depends on validated env.
    AppConfigModule,

    // Structured JSON logging (pino) wired to the request-id correlation.
    LoggerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: buildLoggerParams,
    }),

    // Rate limiting: a permissive global bucket plus a stricter named `auth`
    // bucket applied to sensitive routes via the @AuthThrottle() decorator.
    // Backed by Redis (RedisThrottlerStorage) rather than the default
    // in-memory storage, which would silently under-count once the API runs
    // as more than one instance behind a load balancer (each pod would track
    // its own counters, multiplying the effective limit by pod count).
    //
    // `auth`'s `skipIf` is load-bearing, not decorative: `@nestjs/throttler`
    // runs *every* named throttler against *every* route by default (named
    // throttlers are layered, always-on constraints, not alternatives you
    // pick between). Without `skipIf` here, the strict `auth` bucket would
    // silently rate-limit every endpoint in the app to `auth.limit`, not
    // just the routes wearing `@AuthThrottle()` — found via a real load
    // test against `/water/logs` hitting 429s well under `rateLimit.global`.
    ThrottlerModule.forRootAsync({
      inject: [ConfigService, RedisService, Reflector],
      useFactory: (
        config: ConfigService,
        redis: RedisService,
        reflector: Reflector,
      ) => {
        const global = config.getOrThrow<{ ttl: number; limit: number }>(
          'rateLimit.global',
        );
        const auth = config.getOrThrow<{ ttl: number; limit: number }>(
          'rateLimit.auth',
        );
        const chatbot = config.getOrThrow<{ ttl: number; limit: number }>(
          'rateLimit.chatbot',
        );
        return {
          storage: new RedisThrottlerStorage(redis),
          throttlers: [
            { name: 'default', ttl: global.ttl * 1000, limit: global.limit },
            {
              name: AUTH_THROTTLER,
              ttl: auth.ttl * 1000,
              limit: auth.limit,
              skipIf: (context) =>
                !reflector.getAllAndOverride<boolean>(
                  AUTH_THROTTLE_METADATA_KEY,
                  [context.getHandler(), context.getClass()],
                ),
            },
            {
              name: CHATBOT_THROTTLER,
              ttl: chatbot.ttl * 1000,
              limit: chatbot.limit,
              skipIf: (context) =>
                !reflector.getAllAndOverride<boolean>(
                  CHATBOT_THROTTLE_METADATA_KEY,
                  [context.getHandler(), context.getClass()],
                ),
            },
          ],
        };
      },
    }),

    // Shared infrastructure.
    PrismaModule,
    RedisModule,
    QueueModule,
    AuditLogModule,
    MetricsModule,
    HealthModule,

    // Feature modules.
    AuthModule,
    UsersModule,
    CyclesModule,
    WaterModule,
    NotificationsModule,
    DashboardModule,
    CalendarModule,
    JournalModule,
    MoodSleepModule,
    DietModule,
    FitnessModule,
    BeautyModule,
    InsightsModule,
    SyncModule,
    ChatbotModule,
  ],
  providers: [
    // Envelope every error uniformly.
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
    // Enforce rate limiting globally (default bucket) unless a route opts out
    // or into the auth bucket.
    { provide: APP_GUARD, useClass: ThrottlerGuard },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    // Correlation id must run before anything that logs.
    consumer.apply(RequestIdMiddleware).forRoutes('*');
    consumer.apply(MetricsMiddleware).forRoutes('*');
  }
}
