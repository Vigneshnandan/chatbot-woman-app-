import { applyDecorators, SetMetadata } from '@nestjs/common';
import { SkipThrottle, Throttle } from '@nestjs/throttler';
import { AUTH_THROTTLER, AUTH_THROTTLE_METADATA_KEY } from '../constants';

/**
 * Applies the stricter, named `auth` rate-limit bucket to a route/controller
 * while skipping the permissive global bucket, so brute-force-sensitive
 * endpoints (login, signup, refresh, password reset) get their own tight
 * limit independent of ordinary API traffic.
 *
 * Also stamps `AUTH_THROTTLE_METADATA_KEY` — `@nestjs/throttler` runs every
 * named throttler configured on `ThrottlerModule` against every route by
 * default (named throttlers are layered, always-on constraints, not
 * alternatives you pick between), so without this marker the `auth`
 * bucket's tight limit would silently apply everywhere, not just here.
 * `AppModule`'s `auth` throttler config uses `skipIf` to check this marker
 * and skip itself on any route that isn't explicitly opted in.
 *
 * Usage:
 *   @AuthThrottle()
 *   @Post('login')
 */
export function AuthThrottle() {
  return applyDecorators(
    SetMetadata(AUTH_THROTTLE_METADATA_KEY, true),
    SkipThrottle({ default: true }),
    Throttle({ [AUTH_THROTTLER]: {} }),
  );
}
