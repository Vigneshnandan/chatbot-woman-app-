# Observability

Prometheus-format metrics at `GET /metrics` (root path, not under `/api/v1`
— same convention as `/health`/`/ready`). `@Public()`, like the health
probes, since a scraper carries no JWT — **this must be
network-restricted in any real deployment** (firewalled to the scraper,
never exposed to the public internet): request-duration histograms leak
which routes exist and roughly how much traffic each gets, more than a bare
liveness check does.

---

## What's exposed

- **`http_request_duration_seconds`** (histogram) and **`http_requests_total`**
  (counter), both labeled by `method`, `route`, `status_code`. This is what
  verifies the Global Context's own performance targets: filter by
  `route=~"..."` and compute `histogram_quantile(0.95, ...)` in Prometheus/
  Grafana to check p95 per route against the < 300ms standard / < 800ms
  aggregation-endpoint targets.
  - `route` is **normalized**, not the raw URL:
    `src/infra/metrics/route-normalizer.ts` collapses UUIDs, dates, and
    numeric ids to `:id`/`:date` placeholders (regex-based, not dependent on
    Express route internals), so `/water/logs/<uuid>` reports under one
    label regardless of which log entry — without this, the metric would
    grow one time series per resource ever created, forever.
  - `/health`, `/ready`, and `/metrics` itself are excluded from this metric
    (see `MetricsMiddleware`) — they're polled far more often than real
    traffic and would dwarf/dilute genuine request volume in the data.
- **`http_requests_total`** doubles as the basis for an error-rate alert:
  `sum(rate(http_requests_total{status_code=~"5.."}[5m])) /
  sum(rate(http_requests_total[5m]))` — the alerting rule itself is
  intentionally left to whatever this deploys behind (Grafana/Alertmanager/
  Datadog/etc.), not baked into the app.
- **`bullmq_queue_jobs`** (gauge), labeled by `queue` and `state`
  (waiting/active/delayed/failed/completed/...) for every queue this app
  schedules jobs on (`account-purge`, `data-export`, `notifications`).
  Computed lazily — only queried against Redis when something actually
  scrapes `/metrics`, not via a background poller running regardless of
  whether anyone's watching.
- Node.js process defaults (`prom-client`'s `collectDefaultMetrics`): CPU,
  memory, event-loop lag, GC — useful baseline signal for "is this instance
  under load" without any app-specific instrumentation.

## A real bug this caught

`MetricsMiddleware` originally used `req.path` to both (a) decide whether to
skip recording for `/health`/`/ready`/`/metrics`, and (b) build the `route`
label. That's wrong in a way that doesn't error, doesn't throw, and isn't
obvious from reading the code: this middleware is registered via
`consumer.apply(MetricsMiddleware).forRoutes('*')` (`AppModule`), which
Express mounts as a sub-router at the wildcard. **Inside that mount,
`req.path`/`req.url` are relative to the mount point** — which for a `'*'`
match collapses to `/` for literally every single request, regardless of
the real URL. The bug: every request, no matter the actual endpoint, was
being recorded under `route="/"` — the metric was structurally present and
"looked" like it worked (metric names existed, `/metrics` returned 200,
values incremented) but carried no useful per-route information at all.

This is exactly the kind of bug a shallow manual check (`curl /metrics`,
confirm the metric *names* are present) doesn't catch — it was only found
because `test/metrics.e2e-spec.ts` asserts against the actual **label
values** in the scraped output (`route="/api/v1/notifications/preferences"`
specifically, not just "the string `http_requests_total` appears somewhere
in the response"). Fixed by switching both the exclusion check and the
label to `req.originalUrl` (stripped of its query string), which is the one
`req.*` property that survives sub-router mounting unchanged.

## Verifying the p95 targets locally

```bash
# after some traffic has hit the app:
curl -s http://localhost:3000/metrics | grep http_request_duration_seconds
```

For a real check, run the load-test script (`scripts/load-test.js` — see
`docs/testing.md` for how to run it and the last measured result) against
`/dashboard` and a history endpoint, then compute p95 from the histogram
buckets (or read autocannon's own reported percentiles directly, which is
what the script does).
