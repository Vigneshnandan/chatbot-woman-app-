import { Injectable, Logger } from '@nestjs/common';
import type { ThrottlerStorage } from '@nestjs/throttler';
import { RedisService } from '../redis/redis.service';

// Not re-exported from '@nestjs/throttler''s package root (only the internal
// file), so the shape is redeclared here to match `ThrottlerStorage.increment()`.
interface ThrottlerStorageRecord {
  totalHits: number;
  timeToExpire: number;
  isBlocked: boolean;
  timeToBlockExpire: number;
}

/** Returned when Redis is unreachable — never blocks, matching the fail-open contract below. */
const FAIL_OPEN_RECORD: ThrottlerStorageRecord = {
  totalHits: 0,
  timeToExpire: 0,
  isBlocked: false,
  timeToBlockExpire: 0,
};

/**
 * Redis-backed replacement for `@nestjs/throttler`'s default in-memory
 * storage.
 *
 * The in-memory default tracks hit counts in a process-local `Map` — correct
 * for a single instance, but silently wrong the moment the API scales
 * horizontally: each pod would count hits independently, so the *effective*
 * limit becomes `limit * podCount` and the auth brute-force lockout
 * (`@AuthThrottle()`, `LoginThrottleService`) loses most of its bite. This
 * mirrors `LoginThrottleService`'s own fixed-window-counter + separate
 * block-key design (Phase 3) for consistency, atomically via a Lua script so
 * concurrent requests from multiple instances against the same key can't
 * race past the limit.
 *
 * `key` (from `@nestjs/throttler`'s default `generateKey`) is already a
 * sha256 hash unique per (controller, handler, throttler name, tracker) —
 * no need to fold `throttlerName` in again ourselves.
 *
 * `ThrottlerGuard` is registered globally (see `AppModule`), so it runs on
 * *every* request. Failing closed here — throwing when Redis is unreachable —
 * would turn a Redis outage into a total API outage, directly violating this
 * project's graceful-degradation principle. `increment()` therefore fails
 * open: a Redis error is logged and treated as "not rate limited" rather than
 * propagated.
 */
@Injectable()
export class RedisThrottlerStorage implements ThrottlerStorage {
  private readonly logger = new Logger(RedisThrottlerStorage.name);

  private static readonly SCRIPT = `
    local counterKey = KEYS[1]
    local blockKey = KEYS[2]
    local ttl = tonumber(ARGV[1])
    local limit = tonumber(ARGV[2])
    local blockDuration = tonumber(ARGV[3])

    local blockPttl = redis.call('PTTL', blockKey)
    if blockPttl > 0 then
      local hits = tonumber(redis.call('GET', counterKey)) or (limit + 1)
      local counterPttl = math.max(redis.call('PTTL', counterKey), 0)
      return { hits, math.ceil(counterPttl / 1000), 1, math.ceil(blockPttl / 1000) }
    end

    local hits = redis.call('INCR', counterKey)
    if hits == 1 then
      redis.call('PEXPIRE', counterKey, ttl)
    end
    local counterPttl = math.max(redis.call('PTTL', counterKey), 0)
    local timeToExpire = math.ceil(counterPttl / 1000)

    local isBlocked = 0
    local timeToBlockExpire = 0
    if hits > limit then
      redis.call('SET', blockKey, '1', 'PX', blockDuration)
      isBlocked = 1
      timeToBlockExpire = math.ceil(blockDuration / 1000)
    end

    return { hits, timeToExpire, isBlocked, timeToBlockExpire }
  `;

  constructor(private readonly redis: RedisService) {}

  async increment(
    key: string,
    ttl: number,
    limit: number,
    blockDuration: number,
    // `key` already encodes the throttler name (see class doc); unused here.
    _throttlerName: string,
  ): Promise<ThrottlerStorageRecord> {
    // `{key}` is a Redis Cluster hash tag — harmless on a single instance,
    // and guarantees both sub-keys land on the same slot if this ever moves
    // to a clustered Redis deployment.
    const counterKey = `throttle:{${key}}:count`;
    const blockKey = `throttle:{${key}}:block`;

    try {
      const [totalHits, timeToExpire, isBlocked, timeToBlockExpire] =
        (await this.redis.connection.eval(
          RedisThrottlerStorage.SCRIPT,
          2,
          counterKey,
          blockKey,
          ttl,
          limit,
          blockDuration || ttl,
        )) as [number, number, number, number];

      return {
        totalHits,
        timeToExpire,
        isBlocked: Boolean(isBlocked),
        timeToBlockExpire,
      };
    } catch (err) {
      this.logger.error(
        `Redis unavailable for rate limiting (failing open): ${(err as Error).message}`,
      );
      return FAIL_OPEN_RECORD;
    }
  }
}
