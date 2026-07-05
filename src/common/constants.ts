/** Header carrying the per-request correlation id (in and out). */
export const REQUEST_ID_HEADER = 'x-request-id';

/** Property name the request id is stashed under on the Express request. */
export const REQUEST_ID_PROP = 'id';

/** Named throttler bucket applied to sensitive auth routes. */
export const AUTH_THROTTLER = 'auth';
