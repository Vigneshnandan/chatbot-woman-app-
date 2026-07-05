import Redis from 'ioredis';
import { RedisThrottlerStorage } from './redis-throttler-storage.service';

/**
 * Exercises the Lua-script increment logic against a real Redis instance
 * (the docker-compose `redis` service) — this logic is inherently atomic/
 * server-side, so mocking ioredis would just re-test the mock.
 */
describe('RedisThrottlerStorage', () => {
  const redisUrl = process.env.REDIS_URL ?? 'redis://localhost:6379';
  let client: Redis;
  let storage: RedisThrottlerStorage;

  beforeAll(() => {
    client = new Redis(redisUrl);
    storage = new RedisThrottlerStorage({ connection: client } as never);
  });

  afterAll(async () => {
    await client.quit();
  });

  function uniqueKey(): string {
    return `test-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  }

  afterEach(async () => {
    const keys = await client.keys('throttle:{test-*');
    if (keys.length > 0) {
      await client.del(...keys);
    }
  });

  it('counts hits and stays unblocked under the limit', async () => {
    const key = uniqueKey();
    const first = await storage.increment(key, 60_000, 3, 60_000, 'default');
    expect(first).toMatchObject({ totalHits: 1, isBlocked: false });

    const second = await storage.increment(key, 60_000, 3, 60_000, 'default');
    expect(second).toMatchObject({ totalHits: 2, isBlocked: false });
  });

  it('blocks once the limit is exceeded and keeps returning blocked afterward', async () => {
    const key = uniqueKey();
    for (let i = 0; i < 3; i++) {
      const result = await storage.increment(key, 60_000, 3, 5_000, 'default');
      expect(result.isBlocked).toBe(false);
    }

    // 4th hit crosses the limit of 3.
    const blocked = await storage.increment(key, 60_000, 3, 5_000, 'default');
    expect(blocked.isBlocked).toBe(true);
    expect(blocked.timeToBlockExpire).toBeGreaterThan(0);

    // Still blocked on a subsequent call, without incrementing the counter further.
    const stillBlocked = await storage.increment(
      key,
      60_000,
      3,
      5_000,
      'default',
    );
    expect(stillBlocked.isBlocked).toBe(true);
    expect(stillBlocked.totalHits).toBe(4);
  });

  it('scopes counters independently per key', async () => {
    const keyA = uniqueKey();
    const keyB = uniqueKey();
    await storage.increment(keyA, 60_000, 3, 60_000, 'default');
    await storage.increment(keyA, 60_000, 3, 60_000, 'default');
    const b = await storage.increment(keyB, 60_000, 3, 60_000, 'default');
    expect(b.totalHits).toBe(1);
  });

  it('fails open (never blocks) when Redis is unreachable', async () => {
    // A mocked rejection (rather than a real broken socket) keeps this
    // deterministic and avoids ioredis's own reconnect timers outliving the test.
    const brokenConnection = {
      eval: jest.fn().mockRejectedValue(new Error('ECONNREFUSED (simulated)')),
    };
    const brokenStorage = new RedisThrottlerStorage({
      connection: brokenConnection,
    } as never);

    const result = await brokenStorage.increment(
      uniqueKey(),
      60_000,
      1,
      60_000,
      'default',
    );
    expect(result).toEqual({
      totalHits: 0,
      timeToExpire: 0,
      isBlocked: false,
      timeToBlockExpire: 0,
    });
  });
});
