import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { LoggerModule } from 'nestjs-pino';

import { AppConfigModule } from './config/app-config.module';
import { AUTH_THROTTLER } from './common/constants';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';
import { buildLoggerParams } from './common/logger/logger.config';
import { RequestIdMiddleware } from './common/middleware/request-id.middleware';
import { PrismaModule } from './infra/prisma/prisma.module';
import { RedisModule } from './infra/redis/redis.module';
import { RedisService } from './infra/redis/redis.service';
import { RedisThrottlerStorage } from './infra/throttler/redis-throttler-storage.service';
import { QueueModule } from './infra/queue/queue.module';
import { AuditLogModule } from './infra/audit/audit-log.module';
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
    ThrottlerModule.forRootAsync({
      inject: [ConfigService, RedisService],
      useFactory: (config: ConfigService, redis: RedisService) => {
        const global = config.getOrThrow<{ ttl: number; limit: number }>(
          'rateLimit.global',
        );
        const auth = config.getOrThrow<{ ttl: number; limit: number }>(
          'rateLimit.auth',
        );
        return {
          storage: new RedisThrottlerStorage(redis),
          throttlers: [
            { name: 'default', ttl: global.ttl * 1000, limit: global.limit },
            { name: AUTH_THROTTLER, ttl: auth.ttl * 1000, limit: auth.limit },
          ],
        };
      },
    }),

    // Shared infrastructure.
    PrismaModule,
    RedisModule,
    QueueModule,
    AuditLogModule,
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
  }
}
