/** Minimal shape needed from the underlying HTTP framework instance (Express). */
export interface TrustProxyTarget {
  set(setting: 'trust proxy', value: number): void;
}

/**
 * Configures how many reverse-proxy hops (TRUST_PROXY_HOPS) to trust for
 * X-Forwarded-For/X-Forwarded-Proto.
 *
 * `hops <= 0` (the default) leaves Express's trust-proxy setting untouched —
 * `req.ip` is the raw socket address, which is correct both for local dev and
 * for any deployment where this process is directly internet-facing. Only
 * set `hops` to the exact number of proxies actually in front of this
 * process: trusting a hop that isn't real lets a client spoof its own
 * X-Forwarded-For and silently defeat per-IP rate limiting / audit-log IPs.
 */
export function configureTrustProxy(
  target: TrustProxyTarget,
  hops: number,
): void {
  if (hops > 0) {
    target.set('trust proxy', hops);
  }
}
