/**
 * Bounds how long a promise is allowed to take before being treated as
 * failed.
 *
 * BullMQ requires `maxRetriesPerRequest: null` on its Redis connections (see
 * `infra/queue/redis-connection.util.ts`) — necessary for its own blocking
 * commands, but it also means a `queue.add()`/`queue.remove()` call retries
 * *indefinitely* when Redis is unreachable rather than failing after a few
 * attempts. `NotificationsService`'s methods already catch and swallow
 * errors so a caller's core write path never fails — but catching an error
 * eventually is not the same as failing *fast*: without this, a "Redis is
 * down" scenario would make every period/water/routine log hang for as long
 * as ioredis keeps retrying, not just avoid crashing. This is what actually
 * bounds that to a fixed worst case.
 */
export function withTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  label: string,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`${label} timed out after ${timeoutMs}ms`));
    }, timeoutMs);
    // Only unref in real Node.js environments — some test doubles (or a
    // future non-Node runtime) may return a plain number from setTimeout.
    (timer as unknown as { unref?: () => void }).unref?.();

    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      },
    );
  });
}
