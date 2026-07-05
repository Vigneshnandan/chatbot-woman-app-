import { BullModule } from '@nestjs/bullmq';
import { Global, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { parseRedisConnection } from './redis-connection.util';

/**
 * Shared BullMQ connection config, used by account-lifecycle jobs (Phase 3:
 * scheduled purge, data export) and later by the Notifications Engine
 * (Phase 4). BullMQ requires `maxRetriesPerRequest: null` on its Redis
 * connections — a setting that would be wrong for the app's general-purpose
 * {@link RedisService} client, hence a separate connection here.
 *
 * Feature modules register their own named queues via
 * `BullModule.registerQueue({ name: '...' })`; this module only owns the
 * connection.
 */
@Global()
@Module({
  imports: [
    BullModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        connection: parseRedisConnection(
          config.getOrThrow<string>('redis.url'),
        ),
      }),
    }),
  ],
  exports: [BullModule],
})
export class QueueModule {}
