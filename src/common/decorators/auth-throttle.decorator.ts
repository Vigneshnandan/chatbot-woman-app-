import { applyDecorators } from '@nestjs/common';
import { SkipThrottle, Throttle } from '@nestjs/throttler';
import { AUTH_THROTTLER } from '../constants';

/**
 * Applies the stricter, named `auth` rate-limit bucket to a route/controller
 * while skipping the permissive global bucket, so brute-force-sensitive
 * endpoints (login, signup, refresh, password reset) get their own tight
 * limit independent of ordinary API traffic.
 *
 * Usage:
 *   @AuthThrottle()
 *   @Post('login')
 */
export function AuthThrottle() {
  return applyDecorators(
    SkipThrottle({ default: true }),
    Throttle({ [AUTH_THROTTLER]: {} }),
  );
}
