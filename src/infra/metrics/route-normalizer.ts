const UUID_PATTERN =
  /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;
const DATE_PATTERN = /\b\d{4}-\d{2}-\d{2}\b/g;
const NUMERIC_SEGMENT_PATTERN = /\/\d+(?=\/|$)/g;

/**
 * Collapses path parameters (UUIDs, dates, numeric ids) into fixed
 * placeholders so an HTTP metric labeled by route doesn't explode into one
 * Prometheus time series per distinct resource id — every `/water/logs/:id`
 * request reports under the same label, not one label per log entry ever
 * created. Deliberately regex-based rather than reading Express's
 * `req.route` internals: simpler, and works identically regardless of how
 * deeply a controller nests its routers.
 */
export function normalizeRoute(path: string): string {
  return path
    .replace(UUID_PATTERN, ':id')
    .replace(DATE_PATTERN, ':date')
    .replace(NUMERIC_SEGMENT_PATTERN, '/:id');
}
