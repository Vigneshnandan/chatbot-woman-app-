import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';

/**
 * Shared Redis client (ioredis).
 *
 * Used across the app for caching, rate-limit counters, and — from Phase 4 —
 * BullMQ queues. `lazyConnect` keeps boot resilient: the process starts even
 * if Redis is briefly unavailable, and the readiness probe reports status.
 */
@Injectable()
export class RedisService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(RedisService.name);
  private client?: Redis;

  constructor(private readonly config: ConfigService) {}

  get connection(): Redis {
    if (!this.client) {
      this.client = new Redis(this.config.getOrThrow<string>('redis.url'), {
        lazyConnect: true,
        maxRetriesPerRequest: 2,
        enableReadyCheck: true,
        connectTimeout: 5_000,
        retryStrategy: (times) => {
          if (times > 5) {
            return null; // Give up after 5 retries; allows graceful degradation
          }
          return Math.min(times * 200, 2_000);
        },
      });
      this.client.on('error', (err) =>
        this.logger.error(`Redis client error: ${err.message}`),
      );
    }
    return this.client;
  }

  async onModuleInit(): Promise<void> {
    try {
      await this.connection.connect();
      this.logger.log('Redis connection established.');
    } catch (err) {
      this.logger.warn(
        `Redis not reachable at boot: ${(err as Error).message}. ` +
          'Readiness probe will report NOT ready until it recovers.',
      );
    }
  }

  /** Lightweight round-trip used by the readiness health indicator. */
  async ping(): Promise<void> {
    const pong = await this.connection.ping();
    if (pong !== 'PONG') {
      throw new Error(`Unexpected PING response: ${pong}`);
    }
  }

  async onModuleDestroy(): Promise<void> {
    if (this.client) {
      this.client.disconnect();
      this.logger.log('Redis connection closed.');
    }
  }
}
