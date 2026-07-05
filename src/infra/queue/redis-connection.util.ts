/**
 * Parses REDIS_URL into a plain connection-options object for BullMQ.
 *
 * BullMQ bundles its own `ioredis` dependency, which TypeScript treats as a
 * structurally distinct (and therefore incompatible) type from the app's
 * top-level `ioredis` package — passing an actual `Redis` instance across
 * that boundary fails to type-check. A plain object satisfies BullMQ's
 * `ConnectionOptions` interface structurally, sidestepping the mismatch, and
 * lets BullMQ manage the connection's lifecycle itself.
 */
export function parseRedisConnection(url: string): {
  host: string;
  port: number;
  username?: string;
  password?: string;
  maxRetriesPerRequest: null;
} {
  const parsed = new URL(url);
  return {
    host: parsed.hostname,
    port: Number(parsed.port || 6379),
    username: parsed.username || undefined,
    password: parsed.password || undefined,
    // Required by BullMQ for both Queue and QueueEvents connections.
    maxRetriesPerRequest: null,
  };
}
