# Testing

Two separate Jest configs, run with different scripts:

| | Config | Command | What it needs |
|---|---|---|---|
| Unit | `package.json`'s `jest` block (`rootDir: src`) | `npm test` / `npm run test:cov` | nothing external — pure logic + mocked dependencies |
| E2E | `test/jest-e2e.json` | `npm run test:e2e` | real Postgres + Redis (`docker compose up -d postgres redis`) |

## Current status

```
Unit:  12 suites, 51 tests — passing
E2E:   12 suites, 51 tests — passing
```

Re-run both before trusting these numbers if you've changed anything —
`npm test` (~8s) and `npm run test:e2e` (~80-90s with real Postgres/Redis
up).

## Coverage philosophy

`npm run test:cov` only measures the unit-test config
(`rootDir: src`, `*.spec.ts`) — it looks sparse for most services because
most services are exercised by the **e2e** suite instead (a separate config
that Jest's coverage reporting doesn't merge in). That's deliberate: a
service whose logic is mostly "call Prisma, shape the response" is better
proven correct by a real HTTP round-trip against a real database than by
mocking Prisma in a unit test. Reserve unit tests for services with real
branching logic that's expensive to reach through the full HTTP stack —
see `src/modules/cycles/prediction/cycle-prediction.engine.spec.ts` and
`src/modules/insights/insights.service.spec.ts` for the pattern.

## Known e2e test-isolation gotcha

All e2e spec files share the **same real Redis and Postgres** (the
docker-compose containers), not a mock — this is intentional (the whole
point is integration-level confidence), but it means state can leak between
files if a test doesn't clean up after itself. Two concrete cases this bit
this project:

- **Rate-limiter block keys are IP-scoped and outlive a single test file.**
  `test/rate-limiting.e2e-spec.ts` deliberately trips the `auth` throttler
  bucket's block (see `docs/security.md` §3 for the bug this test guards
  against) — the block key it creates lives in Redis for a real 60-second
  TTL, tracked by IP (`127.0.0.1`, since every suite runs from the same
  machine). Left uncleaned, that block would 429 any *other* suite calling
  `/auth/refresh` from the same IP within that window (this actually
  happened once, surfacing as `auth.e2e-spec.ts` failing with
  "expected 401, got 429" only when run as part of the full suite, never in
  isolation). Fixed by flushing `throttle:*` keys in the test's own
  `afterAll`.
- **Concurrent heavy load on the same Postgres/Redis containers** (e.g. a
  Docker image build running at the same time as `npm run test:e2e`) can
  produce a transient, non-reproducible-in-isolation failure. If a suite
  fails only under full-suite/concurrent conditions and passes cleanly
  alone, suspect contention before suspecting a real bug — but always
  re-run alone to confirm before dismissing it.

If you add a new e2e spec that intentionally manipulates shared state
(Redis keys, global rate-limit counters, anything keyed by IP rather than
by a random per-test user id), clean it up in `afterAll` the same way.

## Load testing

`scripts/load-test.js` — targets this project's own performance goals (p95
< 300ms for standard endpoints, < 800ms for aggregation/history endpoints,
per the Global Context). Signs up a throwaway user, seeds 30 water logs,
then fires `autocannon` at `GET /dashboard` and `GET /water/history` for
10 seconds at 10 connections each, printing p50/p95/p99 and failing (exit
code 1) if either endpoint misses its target or returns any error/non-2xx
response.

**Run it against a real, separately-running instance** — autocannon needs
real HTTP connections, so this can't run against Jest's in-process test
app:

```bash
docker compose up -d postgres redis
npm run build
# Rate limiting is per-IP by default (RATE_LIMIT_LIMIT=120/60s) — a
# single-machine load test looks exactly like one IP hammering the API,
# so raise it for this diagnostic run only (don't ship this in production):
set -a; source .env; set +a
RATE_LIMIT_LIMIT=100000 npm run start:prod &
node scripts/load-test.js
```

Last measured result (local dev machine, 2026-07-06):

```
GET /dashboard       — p50=8ms   p95~13ms  p99=15ms  (target p95 < 300ms) — PASS
GET /water/history   — p50=17ms  p95~22ms  p99=23ms  (target p95 < 800ms) — PASS
```

Not wired into `ci.yml` — a load test contending with the e2e job's own
Postgres/Redis usage on a shared CI runner isn't a meaningful latency
signal. Run it manually against a real environment (or a staging
deployment) when you want a current answer.
