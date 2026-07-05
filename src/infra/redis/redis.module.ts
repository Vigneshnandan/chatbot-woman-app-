import { Global, Module } from '@nestjs/common';
import { RedisService } from './redis.service';

/**
 * Global provider for the shared Redis client. Exported for caching, queues,
 * and the readiness health indicator.
 */
@Global()
@Module({
  providers: [RedisService],
  exports: [RedisService],
})
export class RedisModule {}
