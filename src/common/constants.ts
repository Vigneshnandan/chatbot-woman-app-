/** Header carrying the per-request correlation id (in and out). */
export const REQUEST_ID_HEADER = 'x-request-id';

/** Property name the request id is stashed under on the Express request. */
export const REQUEST_ID_PROP = 'id';

/** Named throttler bucket applied to sensitive auth routes. */
export const AUTH_THROTTLER = 'auth';

/**
 * Reflector metadata key marking a handler/controller as opted into the
 * `auth` throttler bucket. `@nestjs/throttler` applies every *named*
 * throttler configured on `ThrottlerModule` to *every* route by default —
 * a named throttler is a layered, always-on constraint, not a mutually
 * exclusive "pick one bucket" mechanism. Without this marker (and the
 * matching `skipIf` on the `auth` throttler in `AppModule`), the strict
 * `auth` bucket's low limit would silently apply to every endpoint in the
 * app, not just the auth routes it was meant for — see `AuthThrottle()`.
 */
export const AUTH_THROTTLE_METADATA_KEY = 'authThrottleEnabled';

/** Named throttler bucket applied to chatbot message-send routes. */
export const CHATBOT_THROTTLER = 'chatbot';

/**
 * Reflector metadata key marking a handler as opted into the `chatbot`
 * throttler bucket. Same `skipIf` pattern as `AUTH_THROTTLE_METADATA_KEY`.
 */
export const CHATBOT_THROTTLE_METADATA_KEY = 'chatbotThrottleEnabled';
