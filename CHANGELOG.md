# Changelog

All notable changes are documented here, one entry per development phase.

---

## [0.1.0] — 2026-07-06

### Phase 10 — Security & Reliability Hardening

- **Rate limiting** — `@nestjs/throttler` with Redis-backed `RedisThrottlerStorage` (Lua atomic fixed-window counter, fail-open on Redis errors). Two named buckets: global (120 req/60s, all routes) and auth (10 req/60s, `@AuthThrottle()` routes only). Fixed a production-severity bug where the `auth` bucket silently applied to every route; resolved via `Reflector`-based `skipIf` metadata marker.
- **Reverse-proxy trust** — `configureTrustProxy()` helper; `TRUST_PROXY_HOPS` env var controls how many `X-Forwarded-For` hops are trusted for per-IP rate limiting.
- **GitHub Actions CI/CD** — lint → typecheck → unit tests → e2e tests (real Postgres + Redis service containers) → vulnerability scan (`npm audit --audit-level=high`) → Docker build → deploy stub. Separate scheduled workflow for daily Postgres backups.
- **Production Dockerfile** — multi-stage build (builder + production), non-root user, `binaryTargets` for Alpine (`linux-musl-openssl-3.0.x`), health-check instruction.
- **Automated backups** — `scripts/backup-postgres.sh` / `scripts/restore-postgres.sh` using `pg_dump`/`pg_restore` with `${DATABASE_URL%%\?*}` stripping; restore runbook in `docs/runbook-restore.md`.
- **Prometheus metrics** — `MetricsMiddleware` (uses `req.originalUrl`, not `req.path`, to survive sub-router mounting), route normalizer collapsing UUIDs/dates to `:id`/`:date` placeholders, BullMQ queue-depth gauge, `prom-client` default metrics. Guarded `/metrics` endpoint excluded from request histogram.
- **Graceful degradation** — Redis and notification push failures are fail-open; core write logging still returns 201 when both are down (verified by e2e).
- **Data export & account purge** — 11 `DataExporter` implementations; BullMQ `account-purge` job with hard delete of all user data; `withTimeout()` wrapper on all queue producer calls for fast-fail on Redis unavailability.
- **Journal encryption** — AES-256-GCM at rest for all journal entry fields; symmetric key derived from user secret; `x-journal-unlock-token` flow for client-side PIN gate.
- **Load testing** — `scripts/load-test.js` using `autocannon`; measured p95 < 13ms for `/dashboard`, < 22ms for `/water/history` (local dev, 2026-07-06).
- **Test suite** — 12 unit suites / 51 tests, 12 e2e suites / 51 tests; cross-suite Redis isolation fix (throttle key flush in `afterAll`).

### Phase 9 — Cross-module Modules

- Insights service: mood-vs-cycle-phase correlation, sleep quality correlation.
- Offline sync: `POST /sync/batch` (207 Multi-Status), `GET /sync/changes` with cursor.
- Calendar: events CRUD, daily notes, upcoming-events feed for dashboard.
- Notifications: BullMQ `notifications` queue, FCM + Web Push adapters (console no-op in dev), delivery log, per-category preferences with quiet hours.
- Beauty module: routines, steps, completions, product purchase + repurchase reminder.
- Fitness module: exercise logs, manual step counts, trends.
- Diet / weight module: meal logs, calorie goal, weight logs, BMI calculation.
- Dashboard aggregation endpoint.

### Phase 8 — Journal & Advanced Cycle Features

- Journal module with full-text search, PIN-lock, unlock-token flow, soft-delete.
- Cycle prediction engine: ML-light statistical model, configurable window size.
- Symptom logging linked to cycle days.
- Account deletion SLA: soft-delete on request, BullMQ scheduled hard purge after `ACCOUNT_DELETION_SLA_DAYS`.

### Phase 3 — Authentication, Profile & Account Lifecycle

- Email/password signup + login with bcrypt hashing.
- Google Sign-In (server-side ID-token verification).
- JWT access + refresh token pair; single-use refresh rotation; `logout` / `logout-all`.
- Forgot-password / reset-password flow (console mailer in dev, enumeration-safe responses).
- Exponential per-IP and per-account login lockout via Redis.
- Onboarding profile (`PATCH /users/me/profile`).
- Account self-service deletion request endpoint.

### Phase 2 — Database Schema & Shared Data Layer

- Prisma schema covering all domain entities.
- `PrismaService` with connection lifecycle management and shutdown hooks.
- `RedisService` wrapping `ioredis` with health-check probe.
- Config module with `Joi` validation — app refuses to start if any required env var is absent or invalid.
- Pino structured logging via `nestjs-pino`.
- `AllExceptionsFilter` — normalises every unhandled exception into the `{ error: { code, message, details } }` envelope.

### Phase 1 — Project Scaffolding

- NestJS monolith with TypeScript strict mode, Express platform.
- ESLint + Prettier + Husky pre-commit hook (lint-staged).
- Jest unit config (`src/**/*.spec.ts`) and e2e config (`test/jest-e2e.json`).
- Docker Compose (`postgres`, `redis`) for local development.
- `.env.example` with all supported variables documented.
