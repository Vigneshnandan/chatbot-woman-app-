import { HttpException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { RedisService } from '../../infra/redis/redis.service';
import { LOGIN_THROTTLE_PREFIX } from './auth.constants';

interface LoginThrottleConfig {
  maxAttempts: number;
  attemptWindowSeconds: number;
  lockoutBaseSeconds: number;
  lockoutMaxSeconds: number;
}

/**
 * Brute-force protection for login, tracked in Redis by both IP and account
 * (email) independently — on top of (not instead of) the generic per-IP
 * `@AuthThrottle()` bucket already applied to every auth route.
 *
 * A failed attempt increments a rolling-window counter; once it exceeds
 * `maxAttempts`, a lockout key is set with an exponentially growing TTL
 * (`base * 2^(excess attempts)`, capped). The lock is checked — and rejects
 * *before* any password verification — on every login attempt, so a locked
 * account/IP never reaches argon2 (avoids a timing oracle and needless CPU
 * cost under attack).
 */
@Injectable()
export class LoginThrottleService {
  private readonly cfg: LoginThrottleConfig;

  constructor(
    private readonly redis: RedisService,
    config: ConfigService,
  ) {
    this.cfg = config.getOrThrow<LoginThrottleConfig>('loginThrottle');
  }

  /** Throws 423 Locked if either the IP or the account is currently locked out. */
  async assertNotLocked(email: string, ip: string): Promise<void> {
    const [ipLocked, acctLocked] = await Promise.all([
      this.redis.connection.exists(this.lockKey('ip', ip)),
      this.redis.connection.exists(this.lockKey('acct', email)),
    ]);

    if (ipLocked || acctLocked) {
      // 423 Locked — not in @nestjs/common's HttpStatus enum, used as a raw code.
      throw new HttpException(
        {
          code: 'ACCOUNT_LOCKED',
          message: 'Too many failed login attempts. Please try again later.',
        },
        423,
      );
    }
  }

  /** Records a failed attempt for both dimensions; locks out whichever crosses the threshold. */
  async recordFailure(email: string, ip: string): Promise<void> {
    await Promise.all([
      this.bumpAndMaybeLock('ip', ip),
      this.bumpAndMaybeLock('acct', email),
    ]);
  }

  /** Successful login clears the account's own counters (not the shared IP counter). */
  async recordSuccess(email: string): Promise<void> {
    await Promise.all([
      this.redis.connection.del(this.attemptsKey('acct', email)),
      this.redis.connection.del(this.lockKey('acct', email)),
    ]);
  }

  private async bumpAndMaybeLock(
    dimension: 'ip' | 'acct',
    key: string,
  ): Promise<void> {
    const attemptsKey = this.attemptsKey(dimension, key);
    const count = await this.redis.connection.incr(attemptsKey);
    if (count === 1) {
      await this.redis.connection.expire(
        attemptsKey,
        this.cfg.attemptWindowSeconds,
      );
    }

    if (count > this.cfg.maxAttempts) {
      const excess = count - this.cfg.maxAttempts;
      const lockoutSeconds = Math.min(
        this.cfg.lockoutBaseSeconds * 2 ** (excess - 1),
        this.cfg.lockoutMaxSeconds,
      );
      await this.redis.connection.set(
        this.lockKey(dimension, key),
        '1',
        'EX',
        lockoutSeconds,
      );
    }
  }

  private attemptsKey(dimension: 'ip' | 'acct', key: string): string {
    return `${LOGIN_THROTTLE_PREFIX}:attempts:${dimension}:${key}`;
  }

  private lockKey(dimension: 'ip' | 'acct', key: string): string {
    return `${LOGIN_THROTTLE_PREFIX}:lock:${dimension}:${key}`;
  }
}
