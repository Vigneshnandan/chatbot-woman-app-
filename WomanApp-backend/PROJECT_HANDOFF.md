# Project Handoff — Women's Wellness Super App Backend

**Generated:** 2026-07-06
**Repo root:** `E:\SkillToActions\WomanApp`
**Branch:** `master` (no other branches, no git remote configured)
**Last commit:** `4454488` — "feat: Phase 10 security/reliability hardening (part 1)"
**Working tree:** has uncommitted changes (see [Git Status](#git-status))

This document is the single source of truth for resuming this project in a
new session with zero prior context. Read it fully before changing anything.
Where a topic has its own detailed doc already, this file points to it
rather than duplicating it — read those too before touching related code.

---

## Project Overview

### Purpose

A unified backend for a women's wellness "Super App": cycle tracking,
hydration, mood/sleep, journal, calendar, diet, fitness, beauty care, and
cross-module insights — serving **both** an Android app and a responsive
web app from one codebase and one data model.

### Non-negotiable architectural principles (given at project start, still binding)

- **One account, one data model**: every module writes to a shared user
  profile and a common time-series data layer (denormalized `user_id` on
  every log table — see [Database](#database)) so cross-module correlation
  (the Insights module) never needs multi-hop joins.
- **Privacy-first**: reproductive health data is treated as HIPAA-grade
  sensitive. Encrypt in transit, minimize collection, strict access
  logging, no third-party sharing.
- **Stateless API servers** — horizontally scalable, no in-process session
  state (verified explicitly in Phase 10 — see `docs/deployment.md` §1).
- **UTC everywhere** in storage; user timezone lives on the profile;
  scheduling/display logic is timezone-aware (uses `luxon`).
- **Offline-tolerant clients**: idempotent batched sync via
  `client_generated_id` (client-supplied UUID), last-write-wins on
  `updated_at`. See `docs/offline-sync.md`.
- **RBAC from day one** (single `user` role for MVP, mechanism fully built
  for more roles later).
- **Performance targets**: p95 < 300ms standard endpoints, < 800ms
  aggregation/history endpoints. Now measurable — see
  `docs/observability.md`.
- **99.5% uptime target; graceful degradation** — core logging (water,
  period, etc.) must keep working even if Redis/the notifications engine is
  down. This was actually broken in one subtle way and fixed this session
  — see [Bugs Fixed](#bugs-fixed).

### Tech stack

| Concern | Choice |
|---|---|
| Runtime / language | Node.js 20+, TypeScript (strict mode) |
| Framework | NestJS 10 (Express platform) |
| Database | PostgreSQL 16 via Prisma ORM 5.22 |
| Cache / queues | Redis 7, BullMQ (jobs), ioredis (cache/rate-limit) |
| Auth | JWT access + rotating/revocable opaque refresh tokens, Google Sign-In, argon2id |
| Push | Firebase Cloud Messaging (Android), Web Push/VAPID (browser) |
| Logging | pino (structured JSON) via `nestjs-pino`, with PII/secret redaction |
| Metrics | `prom-client`, Prometheus text format at `/metrics` |
| API docs | OpenAPI/Swagger, auto-generated at `/api/docs` |
| Config | `@nestjs/config` + zod validation at boot (refuses to start if invalid) |
| Tests | Jest (unit, `*.spec.ts`) + Supertest (e2e, `*.e2e-spec.ts`) |
| Container | Docker (multi-stage: base/deps/development/build/production), docker-compose for local dev |
| CI/CD | GitHub Actions (`.github/workflows/ci.yml`, `.github/workflows/backup.yml`) — **not yet pushed to a remote**, no remote configured |

### Overall architecture

**Modular monolith.** One NestJS process, one `AppModule`, with ~14
feature modules under `src/modules/`, each following the same shape:
`*.module.ts`, `*.controller.ts`, `*.service.ts`, `dto/`, sometimes
`dashboard/` (a `DashboardCardProvider`), sometimes a pure-logic
subdirectory for testable math (`prediction/`, `gamification/`,
`scheduling/`).

Cross-cutting infrastructure lives under `src/infra/` (Prisma, Redis,
BullMQ queue connection, audit log, Redis-backed rate limiter, Prometheus
metrics) and `src/common/` (decorators, guards live in `auth` module
instead, middleware, the global exception filter, logger config, shared
DTOs, validators).

**Key non-obvious architectural choices**, each with its own rationale
recorded in code comments and/or `docs/`:
1. Global `JwtAuthGuard`/`RolesGuard` are registered as `APP_GUARD`
   providers **from `AuthModule` itself**, not `AppModule` — Nest treats
   `APP_GUARD` as an app-wide multi-provider token regardless of which
   module declares it. Every route is authenticated by default; `@Public()`
   opts out.
2. Refresh tokens are **opaque random secrets, hashed in the DB** — never
   JWTs. The DB row is the sole source of truth for rotation/revocation.
3. A "full account data export" (`GET /users/me/export`) fans out to a
   registry of `DataExporter` implementations (one per module), all living
   under `src/modules/users/export/` rather than scattered per-module — a
   deliberate choice explained in that directory's own doc comments.
4. Notification categories are dynamically registered (a string key, not a
   fixed enum) so future modules can add categories without a migration.
5. BullMQ producer calls (`queue.add`/`queue.remove`) are wrapped in a
   3-second timeout (`with-timeout.ts`) — without it, they retry
   indefinitely against a dead Redis rather than failing fast. This was a
   real bug found and fixed this session (see [Bugs Fixed](#bugs-fixed)).

### Repository structure

```
WomanApp/
├─ .github/workflows/        # ci.yml, backup.yml — GitHub Actions (not yet pushed anywhere)
├─ backend-build-prompts.md  # the ORIGINAL phase-by-phase spec this whole project was built from
├─ docker-compose.yml        # local dev: api + postgres:16 + redis:7
├─ Dockerfile                # multi-stage: base → deps → development|build → production
├─ docs/                     # architecture/ops docs — READ THESE, don't re-derive
│  ├─ data-model.md          # schema rationale, unified time-series pattern, offline-sync idempotency
│  ├─ offline-sync.md        # the /sync/batch contract in detail
│  ├─ security.md            # Phase 10 security audit log — findings, fixes, reasoning
│  ├─ deployment.md          # statelessness verification, migration-on-deploy pattern, Dockerfile notes
│  ├─ observability.md       # metrics system, the route-label bug found, how to check p95 targets
│  └─ runbook-restore.md     # backup/restore procedure — ACTUALLY TESTED, not just written
├─ prisma/
│  ├─ schema.prisma          # single source of truth for the DB schema (~40 models)
│  ├─ migrations/            # 8 migrations, all applied cleanly from empty DB (verified this session)
│  └─ seed.ts                # idempotent: seeds "user" role + 31 daily tips
├─ scripts/
│  ├─ backup-postgres.sh     # pg_dump wrapper — tested end-to-end this session
│  └─ restore-postgres.sh    # pg_restore wrapper — tested end-to-end this session
├─ src/
│  ├─ main.ts                # bootstrap: helmet, CORS, trust-proxy, prefix, Swagger, pipes
│  ├─ app.module.ts           # wires everything; middleware ordering matters (request-id, then metrics)
│  ├─ config/                 # env.validation.ts (zod schema) + configuration.ts (namespaced typed config)
│  ├─ common/                 # cross-cutting: filters, decorators, middleware, validators, logger config
│  ├─ infra/                  # Prisma, Redis, BullMQ queue connection, audit log, throttler storage, metrics
│  ├─ health/                 # /health (liveness), /ready (Postgres+Redis readiness)
│  └─ modules/                # 14 feature modules — see "Backend Architecture" below
└─ test/                      # e2e specs — 11 files, all integration-style against REAL Postgres/Redis
```

---

## Current Status

### Features completed (Phases 1–9, fully built; Phase 10 in progress)

All ten product modules are implemented end-to-end (controller → service →
Prisma), not stubs:

- **Auth & account lifecycle**: signup/login/Google sign-in, JWT
  access + rotating refresh tokens with reuse detection, password reset,
  brute-force lockout, RBAC scaffolding, self-service deletion (soft
  delete → scheduled hard purge), full data export.
- **Cycles (menstrual tracker)**: period/symptom logging, a pure prediction
  engine (next period, fertile window, ovulation, confidence level),
  calendar-view classification, stats/variability.
- **Water tracker**: goal management, logging, gamified streak
  companion (generic gamification service reused elsewhere), history.
- **Notifications engine**: category registry, timezone-aware scheduling
  via BullMQ, quiet hours (suppress/defer policy), FCM + Web Push adapters
  with graceful no-op fallback, delivery logging, "opened" tracking.
- **Dashboard**: card-provider registry pattern (`@DashboardCard()`
  decorator + `DiscoveryModule`), Redis-cached with write-triggered
  invalidation.
- **Calendar**: CRUD + RFC 5545 recurrence expansion, read-only virtual
  cycle-prediction entries merged in (never persisted), daily notes.
- **Journal**: free-text/gratitude entries, PIN lock with unlock-token
  sessions, full-text search (Postgres `tsvector`).
- **Mood & Sleep**: logging + history, cross-midnight duration computed
  server-side.
- **Diet, Fitness, Beauty**: manual logging, BMI, MET-based calorie
  estimates, routines/steps/completions, product repurchase reminders.
- **Insights**: nightly-style (actually on-demand-computed) mood-vs-cycle
  correlation, non-diagnostic disclaimers.
- **Sync**: idempotent batched offline sync (`/sync/batch`), change-cursor
  pull (`/sync/changes`).

**Phase 10 (production readiness) — 8 of 12 sub-tasks done:**

| # | Task | Status |
|---|---|---|
| 1 | Audit every endpoint | ✅ Done — 2 real bugs found & fixed |
| 2 | Encryption at rest + log redaction | ✅ Done — 1 real bug found & fixed |
| 3 | TLS/secrets/rate-limit/reuse-detection baseline | ✅ Done — 1 real gap found & fixed (trust proxy) |
| 4 | Finalize data export + deletion | ✅ Done — export was missing 10 of 11 modules' data |
| 5 | Dependency/vulnerability scanning in CI | ✅ Done |
| 6 | Automated backups + restore runbook | ✅ Done — actually tested, not just documented |
| 7 | Graceful degradation test | ✅ Done — 1 real bug found & fixed (BullMQ hang) |
| 8 | Observability (metrics) | ✅ Done — 1 real bug found & fixed (route label) |
| 9 | Raise test coverage + load-test script | ✅ Done — 1 real bug found & fixed (rate limiter leaking auth bucket everywhere) |
| 10 | GitHub Actions CI/CD pipeline | ✅ Done — not yet pushed/run for real (no remote) |
| 11 | Production Dockerfile + statelessness verification | ✅ Done — 2 real bugs found & fixed |
| 12 | Final docs (api-overview, OpenAPI export, env matrix, CHANGELOG) | ⬜ **NOT STARTED — the only remaining Phase 10 item** |

### Features partially completed

None — **task 9 is now fully complete** (finished in a follow-on
continuation of this session, after the handoff document below was
originally drafted). What actually happened, for continuity: `autocannon`
was properly installed (`npm install --save-dev autocannon`, confirmed via
`node_modules/.bin/autocannon`), `scripts/load-test.js` was written and
run for real against a locally built-and-running production image, and
`docs/testing.md` was created to resolve the dangling forward-reference
`docs/observability.md` already had. Full detail on the real bug this
surfaced is in [Bugs Fixed](#bugs-fixed) (a rate-limiter scoping bug, not a
load-test-script bug) — see also `docs/security.md` §3 and
`docs/testing.md`'s "Known e2e test-isolation gotcha" section for the
knock-on test-isolation issue the fix's regression test itself caused and
how it was resolved.

### Features not started

- **Phase 10 task 12** (final docs): `docs/api-overview.md`, an exported
  OpenAPI JSON/YAML spec file, an environment matrix (dev/staging/prod),
  and a `CHANGELOG.md`. None of these exist yet. **This is the only
  remaining item in the entire Phase 10 checklist.**
- No CI run has ever actually executed (no git remote is configured — see
  [Git Status](#git-status)). The workflow YAML is validated (parsed with
  `js-yaml`, confirmed syntactically correct) but never exercised for real
  by GitHub's runners.
- No real production deployment target is wired up — the `deploy` job in
  `ci.yml` is an explicit, documented stub (echoes instructions, doesn't
  deploy anywhere).
- No real cloud storage for backups — `backup.yml` uploads to GitHub
  Actions artifacts as a demonstration target; swapping in S3/GCS/Azure
  Blob is documented but not implemented (needs real credentials as repo
  secrets first).
- `firebase-admin` and NestJS itself are pinned behind moderate-severity,
  known, tracked vulnerabilities that require major-version bumps
  (firebase-admin 12→14, NestJS 10→11) — deliberately deferred as separate,
  dedicated work (see `docs/security.md` §6 for exact reasoning).

---

## Backend Architecture

### Folder structure (detail beyond the tree above)

Every feature module under `src/modules/<name>/` follows this shape (not
every module has every piece):

```
<name>/
├─ <name>.module.ts
├─ <name>.controller.ts       (sometimes split, e.g. mood.controller.ts + sleep.controller.ts)
├─ <name>.service.ts
├─ <name>.constants.ts        (where there's a fixed vocabulary, e.g. symptom tags)
├─ dto/                        # class-validator DTOs, one file per request/response shape
├─ dashboard/                  # optional: a DashboardCardProvider for this module
├─ prediction/ | gamification/ | scheduling/   # optional: isolated pure-logic submodule (unit-testable)
└─ export/                     # ONLY in users/ — the DataExporter registry (see Design Decisions)
```

### Important modules (non-obvious ones)

- **`src/modules/auth/`** — owns the global `JwtAuthGuard`/`RolesGuard`
  registration (see Design Decision #1). Also: `token.service.ts`
  (opaque-token generation/hashing), `login-throttle.service.ts`
  (Redis-backed brute-force lockout), `google-auth.service.ts`,
  `mailer/` (pluggable interface, console adapter for dev).
- **`src/modules/users/`** — account lifecycle owner: profile CRUD,
  `account-lifecycle.service.ts` (deletion + export orchestration),
  `processors/` (BullMQ workers: `account-purge.processor.ts`,
  `data-export.processor.ts`), `export/` (the `DataExporter` registry —
  11 exporters, one per module + account).
- **`src/modules/notifications/`** — the shared engine every other module
  calls into via `NotificationsService.schedule()/.cancel()/.rescheduleForUser()`.
  Sub-folders: `categories/` (registry), `scheduling/` (the actual BullMQ
  job logic, `next-fire-calculator.service.ts` for timezone math),
  `delivery/` (FCM/WebPush/console adapters + `delivery.service.ts`),
  `devices/` (device token / push subscription registration),
  `preferences/`.
- **`src/modules/dashboard/`** — `dashboard-card.decorator.ts` +
  `DiscoveryModule` auto-discovers every `@DashboardCard()`-decorated
  provider across the app at boot; `dashboard-cache.service.ts` is
  Redis-backed with a best-effort try/catch (never breaks a request if
  Redis is down).
- **`src/modules/cycles/prediction/cycle-prediction.engine.ts`** — a pure,
  dependency-free class (no Prisma/DI) specifically so it's cheaply
  unit-testable. This is the pattern `insights.service.spec.ts` (added
  this session) explicitly could **not** follow as cleanly, because
  `InsightsService`'s math is entangled with Prisma calls — worth
  refactoring into a pure function if you touch this again.

### Middleware (applied globally, in `AppModule.configure()`, in this exact order)

1. `RequestIdMiddleware` — assigns/propagates `x-request-id`, must run
   before anything that logs.
2. `MetricsMiddleware` — records HTTP duration/count on `res.on('finish')`.
   **Uses `req.originalUrl`, not `req.path`** — see [Bugs
   Fixed](#bugs-fixed) for why that distinction matters and bit us once
   already.

### Guards (global, registered as `APP_GUARD` from `AuthModule`)

1. `ThrottlerGuard` (registered from `AppModule`) — backed by
   `RedisThrottlerStorage` (`src/infra/throttler/`), **fails open** on
   Redis errors (critical: this guard runs on every request, so failing
   closed would turn a Redis outage into a total API outage).
2. `JwtAuthGuard` — authenticated by default; `@Public()` opts out.
3. `RolesGuard` — no-op unless a route has `@Roles(...)`.

### Services worth knowing about before touching

- **`RedisThrottlerStorage`** (`src/infra/throttler/`) — a hand-rolled,
  Lua-script-based, atomic fixed-window rate limiter replacing
  `@nestjs/throttler`'s default in-memory storage (which silently breaks
  once you run more than one API instance). Fails open on Redis errors.
- **`NotificationsService`** — contractually **never throws** to callers
  (every public method wraps its body in try/catch). Callers rely on this
  to log core data (periods, water) without the notifications engine being
  able to break that write path. Producer-side BullMQ calls are
  timeout-bounded (`with-timeout.ts`, 3s) for the same reason — see Bugs
  Fixed.
- **`MetricsService`** (`src/infra/metrics/`) — constructs its **own** raw
  BullMQ `Queue` instances (read-only, only calls `getJobCounts()`) rather
  than using `@InjectQueue`, specifically to avoid needing to import every
  feature module that owns a queue just to observe it.
- **`JournalLockService`** — PIN-based unlock-token sessions
  (`journal_lock_sessions` table). **Every** journal-entry-touching route
  (not just reads) must call `assertUnlocked()` — this was a real bug (see
  below).

### Controllers

Full endpoint list is in the [APIs](#apis) section below.

### Models

See [Database](#database) — full Prisma schema breakdown.

### Utilities worth knowing

- `src/infra/queue/redis-connection.util.ts` — `parseRedisConnection()`
  converts a `REDIS_URL` into a **plain object** (not an `ioredis`
  instance) because BullMQ bundles its own `ioredis` copy, which
  TypeScript treats as structurally incompatible with the app's top-level
  one. Passing a plain object sidesteps this entirely.
- `src/infra/metrics/route-normalizer.ts` — collapses UUIDs/dates/numeric
  IDs in a URL path to `:id`/`:date` placeholders, so per-route Prometheus
  labels don't explode into one time series per resource ever created.
  Pure, regex-based, unit-tested (`route-normalizer.spec.ts`).
- `src/modules/notifications/scheduling/with-timeout.ts` — generic promise
  timeout wrapper. See Bugs Fixed for why it exists.
- `src/modules/auth/auth.utils.ts` — `normalizeEmail()`,
  `extractRequestContext()` (pulls IP/user-agent off an Express request
  for audit logging), `buildDeviceInfo()`.

### Authentication & Authorization

- **Access tokens**: short-lived JWTs (default 15m, `JWT_ACCESS_TTL`),
  roles embedded in the payload so RBAC checks never need a DB round trip.
- **Refresh tokens**: opaque random secrets (48 bytes, base64url), **SHA-256
  hashed** in `refresh_tokens.token_hash` — the DB row is the sole source
  of truth. Rotation is atomic and race-safe: a guarded conditional
  `UPDATE ... WHERE id = ? AND revoked_at IS NULL` claims the token before
  issuing a replacement; if the claim fails (0 rows matched — either
  already rotated, or lost a race with a concurrent request), the **whole
  token family** (`family_id`) is revoked as a reuse-theft response.
- **Login brute-force**: `LoginThrottleService` — Redis-backed, tracks
  both per-IP and per-account failure counts independently, exponential
  backoff lockout, checked **before** password verification (avoids a
  timing oracle and wasted argon2 CPU under attack).
- **Timing-safe login**: a lazily-computed, memoized dummy argon2 hash
  (`getDummyHash()` in `auth.service.ts`) is verified against even when the
  email doesn't match any account, so "no such user" and "wrong password"
  take the same time — prevents email enumeration via response timing.
- **RBAC**: `@Roles('admin')` + `RolesGuard`. Only the seeded `user` role
  exists today; the mechanism supports more without code changes to the
  guard.
- **Journal PIN lock**: a *second*, independent auth layer on top of the
  JWT, specifically for journal content — `POST /journal/lock` sets a PIN
  (argon2id-hashed in `journal_locks`), `POST /journal/unlock` verifies it
  and issues a short-lived unlock token (`journal_lock_sessions`, hashed).
  Every journal-entry route (reads **and writes**) requires a valid
  `x-journal-unlock-token` header in addition to the normal JWT.

### Validation

Global `ValidationPipe` (`main.ts`): `whitelist: true,
forbidNonWhitelisted: true, transform: true` — every DTO is a
`class-validator`-decorated class; unknown properties are stripped and
extras rejected outright (mass-assignment protection). Every controller
method's `@Body()`/`@Query()`/`@Param()` uses a typed DTO — verified in the
Phase 10 endpoint audit (`docs/security.md` §1).

### Error handling

`AllExceptionsFilter` (`src/common/filters/all-exceptions.filter.ts`) is
the **single funnel** every error leaves the API through — global
`APP_FILTER`. Produces the mandated envelope:
```json
{
  "error": { "code": "SCREAMING_SNAKE_CASE", "message": "...", "details": {} },
  "timestamp": "ISO-8601",
  "path": "/api/v1/...",
  "requestId": "..."
}
```
- Unexpected (non-`HttpException`) errors are logged server-side with full
  stack trace but **never** leak their message/details to the client — the
  response is a generic `INTERNAL_ERROR`.
- `ValidationPipe`'s `message: string[]` output is mapped to
  `code: 'VALIDATION_ERROR'` with the array surfaced under `details.errors`.
- Terminus health-check failures (`ServiceUnavailableException` thrown by
  `/ready`) get their `HealthCheckResult` (`{status, info, error, details}`)
  mapped into `error.details` — **not** top-level `details` — this tripped
  up a test this session (see Bugs Fixed / gotchas below); remember this if
  you ever assert against `/ready`'s error body shape.

### Logging

`nestjs-pino`, structured JSON (pretty-printed in dev via `LOG_PRETTY`).
Redaction (`src/common/logger/logger.config.ts`) strips known
secret-bearing **structured** paths (`req.headers.authorization`,
`req.body.password`, etc.) — but this redaction **cannot** touch content
interpolated into a plain log **message string** (a `Logger.log(\`...\`)`
call), which is exactly the class of bug found and fixed this session (see
Bugs Fixed #3).

### Metrics

`GET /metrics` (root path, excluded from `/api/v1` prefix and from its own
HTTP metric, `@Public()`). See `docs/observability.md` for full detail:
- `http_request_duration_seconds` / `http_requests_total` — labeled by
  `method`, `route` (normalized), `status_code`.
- `bullmq_queue_jobs` — gauge, lazily computed at scrape time via a
  `collect()` callback, labeled by `queue`/`state`.
- Default Node.js process metrics via `prom-client`'s
  `collectDefaultMetrics`.

---

## Database

### Technology

PostgreSQL 16, accessed via Prisma ORM 5.22 (`@prisma/client` +
`prisma` CLI). Connection pooling/lifecycle managed by `PrismaService`
(`src/infra/prisma/prisma.service.ts`) — boot-tolerant (logs a warning and
keeps the process alive if Postgres is unreachable at startup, rather than
crashing).

### Schema overview

~40 models across these logical groups (see `prisma/schema.prisma`, and
**`docs/data-model.md` for the full rationale** — read that before adding
any new table):

| Group | Models |
|---|---|
| Auth/account | `User`, `UserProfile`, `RefreshToken`, `PasswordResetToken`, `AuditLog`, `Role`, `UserRole` |
| Cycles | `PeriodLog`, `SymptomLog` |
| Water | `WaterLog` |
| Mood/Sleep | `MoodLog`, `SleepLog` |
| Diet | `MealLog`, `WeightLog` |
| Fitness | `ExerciseLog`, `StepLog` |
| Insights | `Insight` |
| Journal | `JournalEntry`, `JournalLock`, `JournalLockSession` |
| Beauty | `BeautyRoutine`, `RoutineStep`, `RoutineCompletion`, `ProductPurchase` |
| Calendar | `CalendarEvent`, `CalendarDailyNote` |
| Notifications | `NotificationPreference`, `ScheduledNotification`, `NotificationDeliveryLog`, `DeviceToken`, `PushSubscription` |
| Content/gamification | `DailyTip`, `UserStreak` |

### The unified time-series pattern (applies to every "log" table)

Every log table has: `id` (server UUID PK), `client_generated_id` (client
UUID, for offline-sync idempotency), `user_id` (**denormalized onto every
table**, even where derivable via a parent FK — deliberate, for
cross-module correlation queries without joins), `occurred_at` (UTC,
indexed with `user_id`), `created_at`/`updated_at`, `source`
(`manual|sync|wearable` — `wearable` reserved unused, for a future
integration with no migration needed), `deleted_at` (soft delete).

Uniqueness: `@@unique([userId, clientGeneratedId])` — scoped **per user**,
not globally, so a malicious/malformed sync payload can't collide with
another user's data.

Some tables deliberately deviate from this pattern (documented in
`docs/data-model.md`): `CalendarEvent` uses `start_at` instead of a generic
`occurred_at` (range queries, not point-in-time); `SymptomLog`/`MoodLog`
tags are `text[]` not enums (open vocabulary); `NotificationPreference`
category is a plain string (dynamic registry, not a fixed enum).

### CHECK constraints

Prisma has no native `@check` attribute — numeric-range constraints
(mood/sleep score 1-5, positive quantities, end-after-start) were
hand-appended to the generated migration SQL. Categorical constraints are
native Postgres enum types instead. Full table of every CHECK constraint
and its rationale is in `docs/data-model.md` §5.

### Relationships

Every log table → `User` via `ON DELETE CASCADE` — this is what makes the
account-deletion hard purge a single `prisma.user.delete()` call cascading
through every table automatically (see `account-purge.processor.ts`).
`BeautyRoutine` → `RoutineStep`/`RoutineCompletion` (also cascade).
`ScheduledNotification` → `NotificationDeliveryLog` (nullable FK,
`SetNull` on delete).

### Migrations completed (8, all applied cleanly, verified this session)

```
20260705160601_init
20260705162045_auth_lifecycle_tables
20260705183801_add_water_goal
20260705185002_add_dashboard_sync_indexes
20260706000001_notifications_engine
20260706000002_nullable_delivery_channel
20260706000003_phase8_calendar_journal_lock
20260706000004_phase9_diet_fitness_beauty_insights
```

**No new migration this session** — the only uncommitted `schema.prisma`
change is a `generator client { binaryTargets = [...] }` addition, which
is a Prisma-Client-generation-time setting only, not a DB schema change (no
migration needed).

**Important operational note discovered this session**: `prisma migrate
dev` **requires an interactive TTY** and refuses to run non-interactively
(even with piped stdin) — this blocked generating migrations directly in
this environment. Workaround used successfully: `npx prisma migrate diff
--from-schema-datasource prisma/schema.prisma --to-schema-datamodel
prisma/schema.prisma --script > migration.sql`, then manually create the
migration folder and hand-edit the SQL (needed anyway, to add CHECK
constraints Prisma can't express natively) before running `prisma migrate
dev` (no `--create-only` flag) to apply the already-written file, or
`prisma migrate deploy` for a clean non-interactive apply.

### Seed data

`prisma/seed.ts` — idempotent (safe to rerun, verified this session by
running it twice and confirming no duplicates): seeds the `user` role and
31 daily tips (upserted by a stable `slug`).

---

## APIs

All routes are versioned under `/api/v1` except `/health`, `/ready`,
`/metrics` (root-level, orchestrator/scraper convention). Every error
response follows the `{ error: {code, message, details}, timestamp, path,
requestId }` envelope. "Auth" column: 🔓 = `@Public()`, 🔒 = JWT required,
🔒🔑 = JWT + journal unlock token required.

### Health / Metrics (root, no `/api/v1` prefix)

| Route | Method | Auth | Purpose |
|---|---|---|---|
| `/health` | GET | 🔓 | Liveness — process up, no dependency checks |
| `/ready` | GET | 🔓 | Readiness — Postgres + Redis connectivity |
| `/metrics` | GET | 🔓 | Prometheus scrape endpoint |

### Auth (`/api/v1/auth`)

| Route | Method | Auth | Body | Purpose |
|---|---|---|---|---|
| `/auth/signup` | POST | 🔓 | `{email, password, timezone?, displayName?}` | Create account (argon2id), auto-login |
| `/auth/login` | POST | 🔓 | `{email, password}` | Email/password login |
| `/auth/google` | POST | 🔓 | `{idToken}` | Google Sign-In (503 if `GOOGLE_CLIENT_ID` unset) |
| `/auth/refresh` | POST | 🔓 | `{refreshToken}` | Rotate refresh token; reuse ⇒ family revoked |
| `/auth/logout` | POST | 🔒 | `{refreshToken}` | Revoke one session |
| `/auth/logout-all` | POST | 🔒 | — | Revoke every session for the user |
| `/auth/forgot-password` | POST | 🔓 | `{email}` | Always 204 regardless of account existence (no enumeration) |
| `/auth/reset-password` | POST | 🔓 | `{token, newPassword}` | Single-use; revokes all sessions on success |

Validation: `email` via `@IsEmail()`; passwords via `@IsStrongPassword({minLength:8, minLowercase:1, minUppercase:1, minNumbers:1})`.

### Users (`/api/v1/users`)

| Route | Method | Auth | Body | Purpose |
|---|---|---|---|---|
| `/users/me` | GET | 🔒 | — | Combined account + profile |
| `/users/me` | PATCH | 🔒 | profile fields | Alias of `/users/me/profile` |
| `/users/me/profile` | GET | 🔒 | — | Profile only |
| `/users/me/profile` | PATCH | 🔒 | `{displayName?, dateOfBirth?, avgCycleLength? (10-90), avgPeriodLength? (1-15), heightCm?, weightKg?, timezone?, unitSystem?, locale?}` | Update profile; timezone change triggers `notifications.rescheduleForUser()` (fire-and-forget) |
| `/users/me` | DELETE | 🔒 | — | Soft-delete + revoke sessions now; hard purge scheduled at `ACCOUNT_DELETION_SLA_DAYS` |
| `/users/me/export` | GET | 🔒 (+ optional `x-journal-unlock-token` header) | — | Full JSON export across all 11 registered exporters; journal section omitted without a valid unlock token |

### Cycles (`/api/v1/cycles`)

| Route | Method | Auth | Body | Purpose |
|---|---|---|---|---|
| `/cycles/periods` | POST | 🔒 | `{clientGeneratedId, startDate, endDate?, flowIntensity}` | Log a period |
| `/cycles/periods/:id` | PATCH | 🔒 | partial period fields | Update |
| `/cycles/periods/:id` | DELETE | 🔒 | `{clientGeneratedId?}` | Soft-delete |
| `/cycles/symptoms` | POST | 🔒 | `{clientGeneratedId, occurredAt, tags[]}` | Log symptoms on any day |
| `/cycles/calendar` | GET | 🔒 | query: month | Per-day classification (predicted/logged period, fertile window, ovulation) |
| `/cycles/stats` | GET | 🔒 | — | Cycle length avg/variability |

`flowIntensity` ∈ `light\|medium\|heavy\|spotting`. Prediction engine
(`prediction/cycle-prediction.engine.ts`) is pure/unit-tested.

### Water (`/api/v1/water`)

| Route | Method | Auth | Body | Purpose |
|---|---|---|---|---|
| `/water/goal` | GET | 🔒 | — | Current daily goal (unit-converted) |
| `/water/goal` | PATCH | 🔒 | `{goalMl}` (bounded by `WATER_GOAL_MIN/MAX_ML`) | Update goal |
| `/water/logs` | POST | 🔒 | `{clientGeneratedId, preset? \| amountMl?, occurredAt?}` | Log intake |
| `/water/logs/:id` | DELETE | 🔒 | — | Undo a log |
| `/water/today` | GET | 🔒 | — | Progress + gamification state |
| `/water/history` | GET | 🔒 | query: range (`daily\|weekly\|monthly`) | Chart-ready aggregates |

### Notifications (`/api/v1/notifications`)

| Route | Method | Auth | Body | Purpose |
|---|---|---|---|---|
| `/notifications/preferences` | GET | 🔒 | — | Every registered category + effective preference |
| `/notifications/preferences` | PATCH | 🔒 | `{category, enabled?, frequencyMinutes?, quietHoursStart?, quietHoursEnd?}` | Update one category |
| `/notifications/devices` | POST | 🔒 | `{fcmToken}` | Register/refresh an FCM device token (idempotent) |
| `/notifications/subscriptions` | POST | 🔒 | `{endpoint, keys:{p256dh, auth}}` | Register a Web Push subscription |
| `/notifications/delivery-log/:id/opened` | POST | 🔒 | — | Client reports a notification was opened (idempotent; 404 for another user's id, not 403) |

### Dashboard (`/api/v1/dashboard`)

| Route | Method | Auth | Purpose |
|---|---|---|---|
| `/dashboard` | GET | 🔒 | Composes every registered `DashboardCardProvider`'s card, Redis-cached |

### Calendar (`/api/v1/calendar`)

| Route | Method | Auth | Body | Purpose |
|---|---|---|---|---|
| `/calendar/events` | POST | 🔒 | `{clientGeneratedId, title, description?, startAt, endAt?, allDay?, recurrenceRule?, reminderOffsetsMinutes?}` | Create event |
| `/calendar/events/:id` | PATCH | 🔒 | partial fields | Update |
| `/calendar/events/:id` | DELETE | 🔒 | — | Delete |
| `/calendar` | GET | 🔒 | query: from, to | Expanded occurrences + read-only predicted period/ovulation entries |
| `/calendar/upcoming` | GET | 🔒 | — | Dashboard card source |
| `/calendar/notes/:localDate` | PUT | 🔒 | `{note}` | Upsert a daily note |
| `/calendar/notes/:localDate` | DELETE | 🔒 | — | Delete a daily note |

### Journal (`/api/v1/journal`) — every entry route needs `x-journal-unlock-token`

| Route | Method | Auth | Body | Purpose |
|---|---|---|---|---|
| `/journal/lock` | POST | 🔒 | `{pin}` | Set/replace PIN |
| `/journal/unlock` | POST | 🔒 | `{pin}` | Verify PIN, get unlock token |
| `/journal/entries` | POST | 🔒🔑 | `{clientGeneratedId, entryType, occurredAt, content?, gratitudeItems?, moodTag?, photoKey?}` | Create (requires unlock — fixed this session, see Bugs Fixed) |
| `/journal/entries` | GET | 🔒🔑 | query: from, to | List |
| `/journal/entries/:id` | GET | 🔒🔑 | — | Read one |
| `/journal/entries/:id` | PATCH | 🔒🔑 | partial fields | Update (requires unlock — fixed this session) |
| `/journal/entries/:id` | DELETE | 🔒🔑 | — | Soft-delete (requires unlock — fixed this session) |
| `/journal/search` | GET | 🔒🔑 | query: q | Full-text search (Postgres tsvector) |

### Mood & Sleep (`/api/v1/mood`, `/api/v1/sleep`)

| Route | Method | Auth | Body | Purpose |
|---|---|---|---|---|
| `/mood/logs` | POST | 🔒 | `{clientGeneratedId, occurredAt, score (1-5), emoji?, tags?}` | Log mood |
| `/mood/history` | GET | 🔒 | query: from, to | Chart-ready |
| `/sleep/logs` | POST | 🔒 | `{clientGeneratedId, bedtime, wakeTime, quality (1-5)}` | Log sleep (duration computed server-side) |
| `/sleep/history` | GET | 🔒 | query: from, to | Chart-ready |

### Diet & Weight (`/api/v1`)

| Route | Method | Auth | Body | Purpose |
|---|---|---|---|---|
| `/diet/goal` | PATCH | 🔒 | `{calorieGoal (800-6000)}` | Update calorie goal |
| `/diet/meals` | POST | 🔒 | `{clientGeneratedId, occurredAt, mealName, calories, mealType, proteinG?, carbsG?, fatG?}` | Log a meal |
| `/diet/today` | GET | 🔒 | — | Calories consumed vs goal |
| `/weight/logs` | POST | 🔒 | `{clientGeneratedId, occurredAt, weightKg}` | Log weight |
| `/weight/history` | GET | 🔒 | — | Trend series |
| `/diet/bmi` | GET | 🔒 | — | BMI from profile height + latest weight, WHO category, disclaimer |

### Fitness (`/api/v1/fitness`, `/api/v1/weight`)

| Route | Method | Auth | Body | Purpose |
|---|---|---|---|---|
| `/fitness/exercise/logs` | POST | 🔒 | `{clientGeneratedId, occurredAt, type, durationMinutes, intensity}` | Log exercise (MET-based calorie estimate) |
| `/fitness/steps` | PUT | 🔒 | `{stepDate, steps}` | One editable value per local day |
| `/fitness/trends` | GET | 🔒 | — | Frequency + calories per week/month |

### Beauty (`/api/v1/beauty`)

| Route | Method | Auth | Body | Purpose |
|---|---|---|---|---|
| `/beauty/routines` | POST | 🔒 | `{clientGeneratedId, name, category, reminderLocalTime?}` | Create routine |
| `/beauty/routines` | GET | 🔒 | — | List |
| `/beauty/routines/:id/steps` | POST | 🔒 | `{clientGeneratedId, stepOrder, title, instructions?}` | Add step |
| `/beauty/routines/:id/completions` | POST | 🔒 | `{clientGeneratedId}` | Log completion (streak-enabled) |
| `/beauty/products/purchases` | POST | 🔒 | `{productName, purchaseDate, estimatedDurationDays}` | Schedules a repurchase reminder |

### Insights (`/api/v1/insights`)

| Route | Method | Auth | Purpose |
|---|---|---|---|
| `/insights` | GET | 🔒 | Computes-then-lists non-diagnostic correlations (mood vs cycle phase) |

### Sync (`/api/v1/sync`)

| Route | Method | Auth | Body | Purpose |
|---|---|---|---|---|
| `/sync/batch` | POST | 🔒 | `{operations: [{module, op, clientGeneratedId, payload, occurredAt}]}` | Idempotent batched writes, 207-style per-item results |
| `/sync/changes` | GET | 🔒 | query: since (cursor) | Pull server-side changes for multi-device consistency |

See `docs/offline-sync.md` for the full idempotency/conflict-resolution contract.

---

## Important Design Decisions

Each decision below includes the **why**, since that's what a future
session needs to avoid re-litigating settled tradeoffs.

1. **Opaque refresh tokens, not JWTs.** The DB is always the source of
   truth for revocation anyway (rotation, family-revocation), so signing a
   JWT for the refresh token would be pure redundant ceremony. A random
   secret, hashed with fast SHA-256 (not argon2 — the token's own entropy
   is the security boundary, not password-style brute-force resistance),
   is the right primitive.

2. **Refresh-token race safety via a guarded conditional UPDATE, not a
   lock.** `UPDATE refresh_tokens SET revoked_at = now() WHERE id = ? AND
   revoked_at IS NULL` — if two requests race with the same valid token,
   only one can flip `revoked_at`; the loser's `count` is 0, treated
   identically to genuine reuse (revoke the whole family). No explicit
   locking needed; Postgres's own row-level MVCC does the work.

3. **`user_id` denormalized onto every log table**, even where derivable
   via a parent FK (e.g. `RoutineStep.user_id` duplicates
   `routine.user_id`). This is what makes the "common time-series data
   layer" usable for cross-module correlation (Insights) without an N-join
   fan-out. Deliberate normalization tradeoff, not an oversight.

4. **`DataExporter`s live under `src/modules/users/export/`, not one per
   feature module.** A full-account export is fundamentally an
   account-lifecycle concern; having 10+ feature modules each export a
   provider back to `UsersModule` would mean threading new cross-module
   imports through the whole app for what's a handful of self-contained
   Prisma queries. `JournalDataExporter` is the one exception needing a
   cross-module dependency (`JournalLockService`, to enforce the unlock
   gate) — `JournalModule` exports what's needed, `UsersModule` imports
   `JournalModule`.

5. **Journal export requires the unlock token too, threaded through a
   BullMQ job payload.** A full data export must not become a bypass route
   around the PIN lock — if no valid `x-journal-unlock-token` is supplied,
   that section of the export is present but explicitly marked `{excluded:
   true, reason: "..."}`, not silently omitted or blocking the rest of the
   export. Because the unlock token now flows through the `data-export`
   queue's job payload, that queue was given `removeOnComplete`/
   `removeOnFail: true` so the token never lingers in Redis job history.

6. **BullMQ `maxRetriesPerRequest: null` is required** (BullMQ's own
   constraint, for its blocking commands) **but dangerous on producer-side
   calls** — see Bugs Fixed #4. The fix (`with-timeout.ts`) is scoped to
   producer calls only; BullMQ *workers* are left with their default
   indefinite-reconnect behavior, which is correct for them (a worker
   should keep trying to reconnect so it resumes processing without a
   restart once Redis recovers).

7. **Metrics/rate-limiter fail open, not closed.** Both `ThrottlerGuard`
   (via `RedisThrottlerStorage`) and the metrics middleware are global —
   they run on literally every request. If either failed *closed* on a
   Redis error, a Redis outage would become a total API outage, directly
   contradicting the graceful-degradation principle. Both catch Redis
   errors and proceed as if nothing were being limited/measured.

8. **`LogSource` enum ships with `manual|sync|wearable`** from day one
   (Phase 2), even though nothing produces `wearable` yet — adding an enum
   value to an already-created Postgres enum type later requires an `ALTER
   TYPE ... ADD VALUE`, which Postgres restricts inside transactions.
   Reserving the slot now avoids that migration entirely later.

9. **pgcrypto column encryption was considered and explicitly rejected**
   for `journal_entries.content`/`symptom_logs.tags` — journal's full-text
   search runs `to_tsvector()` directly against the plaintext `content`
   column; encrypting it would silently and permanently break search
   (searching encrypted bytes for a plaintext query can never match).
   Decision: rely on disk/volume-level encryption at rest (a deployment
   requirement, documented in `docs/security.md` §2) instead. If a future
   field genuinely needs both encryption and no search requirement,
   pgcrypto is still the right tool *then* — this isn't a blanket
   rejection of the technique.

10. **`TRUST_PROXY_HOPS` defaults to 0 (don't trust any proxy).** Found
    during the Phase 10 audit: without configuring Express's `trust proxy`
    setting, `req.ip` silently returns the load balancer's address once
    deployed behind one, breaking per-IP rate limiting and audit-log IPs.
    But trusting a hop that isn't real lets a client spoof its own IP via
    `X-Forwarded-For` — so this is opt-in per deployment (set to `1` for
    the standard single-load-balancer setup), never assumed.

---

## Bugs Fixed

Every one of these was found during the Phase 10 hardening pass, mostly by
actually running things end-to-end rather than by code review alone.

### 1. Journal write endpoints bypassed the PIN-lock

- **Root cause**: `JournalController`'s `createEntry`/`updateEntry`/
  `deleteEntry` never called `JournalLockService.assertUnlocked()` — only
  the read endpoints (`listEntries`, `getEntry`, `search`) did.
- **Files changed**: `src/modules/journal/journal.controller.ts`,
  `test/phase8.e2e-spec.ts` (existing test updated to unlock before
  creating an entry, plus new assertions for update/delete).
- **Final solution**: added `@Headers('x-journal-unlock-token')` +
  `await this.locks.assertUnlocked(...)` to all three write handlers,
  identical to the read handlers' pattern.
- **Why it works**: the unlock-token check is now structurally consistent
  across every entry-touching route — a stolen/leaked JWT alone can no
  longer create, modify, or destroy private journal content without also
  knowing the PIN.

### 2. Notification delivery-log ownership check leaked existence via status code

- **Root cause**: `DeliveryLogController.reportOpened()` did
  `findUnique({where: {id}})` then separately compared `entry.userId !==
  user.id`, throwing 403 if it didn't match vs 404 if the row didn't exist
  — letting a client distinguish "exists but isn't yours" from "doesn't
  exist" and enumerate other users' valid ids.
- **Files changed**: `src/modules/notifications/delivery/delivery-log.controller.ts`,
  `test/notifications.e2e-spec.ts` (new test with a second user proving
  both cases return identical 404).
- **Final solution**: single `findFirst({where: {id, userId}})` — returns
  404 either way.
- **Why it works**: no information about other users' row existence is
  ever distinguishable from the response.

### 3. Health data could leak into logs via no-op push adapters

- **Root cause**: `ConsolePushAdapter`, and the no-op fallback paths of
  `FcmPushAdapter`/`WebPushAdapter` (active whenever push isn't configured
  — i.e. every local/dev environment), logged the notification's
  `title`/`body` verbatim via string interpolation
  (`` `[console-push] ${message.title}: ${message.body}` ``). Those fields
  can carry health-related content — e.g. `calendar.service.ts` passes a
  calendar event's free-text `description` straight through as the
  notification body.
- **Files changed**: `console-push.adapter.ts`, `fcm-push.adapter.ts`,
  `web-push.adapter.ts` (all three no-op logging call sites), plus a new
  test `src/modules/notifications/delivery/log-redaction.spec.ts`.
- **Final solution**: log only `category` + content **length**, never the
  content itself.
- **Why it works**, and **why pino's `redact` config couldn't have caught
  this**: `redact` only strips known JSON paths on *structured*
  request/response log objects — it can't touch a plain string built via
  template-literal interpolation. The test was verified to actually FAIL
  against the old code (reverted, ran, confirmed failure, restored the
  fix) before being trusted — see `docs/security.md` §2 for the full
  writeup.

### 4. BullMQ producer calls could hang indefinitely against a dead Redis

- **Root cause**: BullMQ requires `maxRetriesPerRequest: null` on its Redis
  connections (for its own blocking commands). With that setting, a
  `queue.add()`/`queue.remove()` call against an unreachable Redis doesn't
  fail after a few attempts — it retries **indefinitely** with increasing
  backoff. `NotificationsService`'s methods are structured to never
  *throw* (full try/catch), but "never throws" and "fails fast" turned out
  to be two different guarantees — only the first was actually
  implemented. Found while writing `test/graceful-degradation.e2e-spec.ts`:
  period logging (which calls `notifications.schedule()` twice) hung for
  the full 30-second Jest timeout instead of degrading gracefully.
- **Files changed**: new `src/modules/notifications/scheduling/with-timeout.ts`,
  wired into `enqueue-notification-job.ts` (the shared `queue.add`/`remove`
  helper) and `NotificationsService.cancel()`'s direct `queue.remove()` call.
- **Final solution**: every producer-side BullMQ call is wrapped in a
  3-second timeout; a timeout is treated as a failure by the try/catch
  that was already there.
- **Why it works**: bounds the worst-case latency to a fixed, small value
  regardless of how long ioredis internally retries, without touching
  BullMQ workers' own (correct, and different) indefinite-reconnect
  behavior.

### 5. Redis-backed rate limiter could turn a Redis outage into a total API outage

- **Root cause**: while replacing `@nestjs/throttler`'s in-memory storage
  (which silently under-counts once you run more than one API instance —
  a separate issue, see below) with a Redis-backed one, the naive
  implementation would throw on a Redis connection error — but
  `ThrottlerGuard` is global, running on *every* request.
- **Files changed**: `src/infra/throttler/redis-throttler-storage.service.ts`.
- **Final solution**: `increment()` catches any Redis error and returns a
  "not blocked, zero hits" record instead of propagating.
- **Why it works**: a Redis outage degrades to "no rate limiting" rather
  than "no API at all" — consistent with the graceful-degradation
  principle. (The underlying in-memory-storage issue this was fixing in
  the first place: each replica would count hits independently, silently
  multiplying the effective rate limit by replica count — not a "bug" so
  much as a latent horizontal-scaling gap, closed proactively during the
  Phase 10 statelessness audit.)

### 6. `/metrics` recorded every single request under the same `route="/"` label

- **Root cause**: `MetricsMiddleware` used `req.path` both to decide
  whether to skip `/health`/`/ready`/`/metrics` and to build the `route`
  label. The middleware is registered via
  `consumer.apply(MetricsMiddleware).forRoutes('*')`, which Express mounts
  as a sub-router at the wildcard — **inside that mount, `req.path`/
  `req.url` are relative to the mount point**, which for a `'*'` match
  collapses to `/` for every request, regardless of the real URL. This
  doesn't error or throw; the metric "looked" like it worked (names
  present, values incrementing) but carried zero per-route information.
- **Files changed**: `src/infra/metrics/metrics.middleware.ts`, new test
  `test/metrics.e2e-spec.ts`.
- **Final solution**: switched both the exclusion check and the label to
  `req.originalUrl` (stripped of its query string) — the one property that
  survives sub-router mounting unchanged.
- **Why it works**, and **why this needed a real e2e test to catch**: a
  shallow manual check (`curl /metrics`, confirm metric *names* exist)
  would never catch this — it was only found because the e2e test asserts
  against the actual **label values** in the scraped text
  (`route="/api/v1/notifications/preferences"` specifically). Verified by
  adding temporary debug logging, confirming `req.path` was always `/`
  while `req.originalUrl` held the true path, before fixing.

### 7. Dockerfile: production image could never reach Postgres

Two separate, compounding bugs, both masked by the app's own
graceful-degradation design (the container "boots successfully" either
way — `PrismaService.onModuleInit()` catches the connection failure and
logs a warning rather than crashing):

- **7a. `deps` stage never copied `prisma/`.** `npm ci` triggers this
  project's own `postinstall` (`prisma generate`), which needs
  `prisma/schema.prisma` present — the stage only copied
  `package.json`/`package-lock.json`.
  - **Fix**: `COPY prisma ./prisma` added to the `deps` stage before `npm ci`.
- **7b. Prisma's query engine couldn't load at runtime.** `node:20-alpine`
  ships OpenSSL 3.x but has no `openssl`/`libssl` package installed by
  default. Without it, `prisma generate` can't detect which engine binary
  to bundle and silently defaults to an older, incompatible one
  (`libquery_engine-linux-musl.so.node`, needing `libssl.so.1.1`, which
  doesn't exist on the image at all). Separately, even the *correct*
  engine (`linux-musl-openssl-3.0.x`) needs `libssl.so.3` present at
  runtime to dynamically link against.
  - **Fix**: `prisma/schema.prisma`'s `generator client` block now
    explicitly lists `binaryTargets = ["native",
    "linux-musl-openssl-3.0.x"]`; both the `base` and `production`
    Dockerfile stages now `apk add openssl`.
- **Files changed**: `Dockerfile`, `prisma/schema.prisma`.
- **Why it works, and how it was verified**: built the `production` target
  image for real, ran it attached to the docker-compose network with real
  Postgres/Redis, and confirmed `/health`, `/ready` (both dependencies
  reporting `up`), a real `POST /auth/signup` round-trip, and the
  Dockerfile's own `HEALTHCHECK` directive all succeed — not just that the
  process starts. Full writeup in `docs/deployment.md`.

### 8. Backup/restore scripts: `pg_dump`/`pg_restore` reject Prisma's connection string

- **Root cause**: Prisma's `DATABASE_URL` carries a `?schema=public` query
  parameter that `pg_dump`/`pg_restore` don't understand
  (`invalid URI query parameter: "schema"`).
- **Files changed**: `scripts/backup-postgres.sh`, `scripts/restore-postgres.sh`.
- **Final solution**: both scripts strip everything from `?` onward
  before passing the URL to `pg_dump`/`pg_restore` (`"${DATABASE_URL%%\?*}"`).
- **Why it works**: `pg_dump` backs up every schema by default anyway, so
  the parameter wasn't needed — it just needed to not be passed through
  literally. Verified via a full, real backup → restore-into-a-fresh-
  scratch-database → row-count-and-marker-row-verification cycle (see
  `docs/runbook-restore.md` §4 for the exact commands and results).

### 9. Rate limiter's strict `auth` bucket was silently rate-limiting every endpoint in the API

- **Root cause**: `@nestjs/throttler` runs *every* named throttler
  configured on `ThrottlerModule` against *every* route by default — named
  throttlers are layered, always-on constraints (think "burst limit AND
  sustained limit, both always checked"), not alternatives a route picks
  between. `@AuthThrottle()` (`src/common/decorators/auth-throttle.decorator.ts`)
  applied `SkipThrottle({ default: true })` + `Throttle({ auth: {} })` to
  `/auth/*` routes — which correctly told the permissive `default` bucket
  to skip itself there, but never told every *other* route in the app to
  skip the strict `auth` bucket. The result: the `auth` bucket
  (`AUTH_RATE_LIMIT_LIMIT`, default 10 requests per 60s) was silently
  enforced on **every single endpoint**, not just auth routes — found when
  `scripts/load-test.js`'s 30-request water-log seeding loop (a plain route
  with zero rate-limit decorators) started returning 429 after the 10th
  request, and raising `RATE_LIMIT_LIMIT` (the `default` bucket's own
  limit) to 100,000 changed nothing, because `default` was never the
  binding constraint. Confirmed by inspecting the real Redis throttle keys
  directly (`docker exec womanapp-redis redis-cli KEYS "throttle:*"` /
  `GET`/`TTL` on the `:count`/`:block` keys) and by reading
  `@nestjs/throttler`'s own `ThrottlerGuard.canActivate()` source in
  `node_modules` to confirm it iterates every configured throttler
  unconditionally unless skipped per-name at the handler/class level.
  **Smoking-gun evidence this was long-standing and previously
  unrecognized**: every one of the 8 pre-existing e2e spec files
  independently set `process.env.AUTH_RATE_LIMIT_LIMIT = '1000'` in its own
  top-of-file setup — a workaround for exactly this symptom, applied file
  by file without anyone tracing it back to this root cause.
- **Files changed**: `src/common/constants.ts` (added
  `AUTH_THROTTLE_METADATA_KEY`), `src/common/decorators/auth-throttle.decorator.ts`
  (now also stamps that metadata key via `SetMetadata`), `src/app.module.ts`
  (the `auth` throttler's config in `ThrottlerModule.forRootAsync` now
  injects `Reflector` and adds a `skipIf` that skips the `auth` bucket
  unless the metadata key is present on the handler/class). New test:
  `test/rate-limiting.e2e-spec.ts`.
- **Final solution**: `@AuthThrottle()` now stamps a custom Reflector
  metadata marker (`AUTH_THROTTLE_METADATA_KEY`) in addition to its
  existing `SkipThrottle`/`Throttle` calls. The `auth` throttler's own
  config entry in `AppModule` adds a `skipIf: (context) =>
  !reflector.getAllAndOverride(AUTH_THROTTLE_METADATA_KEY, [handler, classRef])`
  — so the `auth` bucket now only ever runs on routes that explicitly opted
  in via `@AuthThrottle()`, exactly mirroring how `SkipThrottle({default:true})`
  already scoped the `default` bucket away from those same routes.
- **Why it works**: this makes the two buckets genuinely mutually
  exclusive per route (auth routes get only the strict bucket, everything
  else gets only the permissive one) instead of relying on the
  named-throttler feature's actual "all throttlers apply everywhere unless
  skipped" semantics, which is what caused the bug in the first place.
  Verified three ways: (1) a new regression test
  (`test/rate-limiting.e2e-spec.ts`) that deliberately does **not** override
  `AUTH_RATE_LIMIT_LIMIT` (unlike every other e2e spec) and asserts 15
  requests to `POST /water/logs` all succeed while 15 requests to
  `POST /auth/refresh` still trip a 429 at the expected limit; (2) the full
  e2e suite (all 12 files, 51 tests) still passes; (3) `scripts/load-test.js`
  run against a real built-and-running instance with the *default*
  `AUTH_RATE_LIMIT_LIMIT` (10) succeeds cleanly at far higher request
  volumes than 10 per route.
- **A second, smaller bug this surfaced and fixed along the way**: the new
  regression test's second assertion (proving `auth` still rate-limits
  auth routes) deliberately trips the `auth` bucket's block for
  `POST /auth/refresh`. Because all e2e suites share the same real,
  IP-tracked Redis, that block (a genuine 60-second TTL) leaked into
  `auth.e2e-spec.ts`'s own refresh-related tests when run as part of the
  full suite (passed in isolation, failed only in the full run — a classic
  test-isolation symptom). Fixed by having `rate-limiting.e2e-spec.ts`
  flush all `throttle:*` Redis keys in its own `afterAll`, matching the
  cleanup pattern already used in its `beforeAll`. Documented in
  `docs/testing.md`'s "Known e2e test-isolation gotcha" section so the
  next person who writes a rate-limit-adjacent test doesn't rediscover this
  the hard way.

---

## Files Modified

This session (Phase 10 continuation) touched or created the following.
Files already covered in detail above aren't re-explained here.

**New infrastructure:**
- `src/infra/throttler/redis-throttler-storage.service.ts` (+ `.spec.ts`) — Redis-backed rate limiter, fail-open.
- `src/infra/metrics/` (new directory) — `metrics.service.ts`, `metrics.middleware.ts`, `metrics.controller.ts`, `metrics.module.ts`, `route-normalizer.ts` (+ `.spec.ts`).
- `src/common/bootstrap/trust-proxy.ts` (+ `.spec.ts`) — extracted, testable `TRUST_PROXY_HOPS` logic.
- `src/modules/notifications/scheduling/with-timeout.ts` — BullMQ producer-call timeout wrapper.

**New export/lifecycle code:**
- `src/modules/users/export/` — 8 new `*-data-exporter.ts` files (cycles, water, mood-sleep, diet, fitness, beauty, calendar, notifications, insights, journal), extending the pre-existing `account-data-exporter.ts`.
- `src/modules/users/export/data-exporter.interface.ts` — extended with `DataExportContext` for the journal unlock-token threading.
- `src/modules/journal/storage/journal-storage.interface.ts` / `local-journal-storage.service.ts` — added `deletePhoto()` (path-traversal-guarded, ENOENT-tolerant).

**Modified for the bug fixes above:** `src/modules/journal/journal.controller.ts`, `src/modules/notifications/delivery/delivery-log.controller.ts`, `src/modules/notifications/delivery/console-push.adapter.ts` / `fcm-push.adapter.ts` / `web-push.adapter.ts`, `src/modules/notifications/scheduling/enqueue-notification-job.ts` / `notifications.service.ts`, `src/modules/users/account-lifecycle.service.ts` / `processors/account-purge.processor.ts` / `processors/data-export.processor.ts` / `users.controller.ts` / `users.module.ts`, `src/modules/journal/journal.module.ts` (now exports `JournalLockService` + `JOURNAL_STORAGE`).

**Config/bootstrap:** `src/config/env.validation.ts` / `configuration.ts` (added `TRUST_PROXY_HOPS`, `JOURNAL_PHOTO_STORAGE_DIR`), `src/main.ts` (trust-proxy wiring, `/metrics` prefix exclusion), `src/app.module.ts` (Redis-backed throttler storage, `MetricsModule`, `MetricsMiddleware`).

**Ops/infra (new files):**
- `.github/workflows/ci.yml` — lint/typecheck/unit/e2e/audit/docker-build/deploy-stub pipeline.
- `.github/workflows/backup.yml` — scheduled daily backup (cron + `workflow_dispatch`).
- `scripts/backup-postgres.sh`, `scripts/restore-postgres.sh`, `scripts/load-test.js`.
- `Dockerfile` — `COPY prisma`, `apk add openssl` (×2 stages), `HEALTHCHECK` directive.
- `docs/deployment.md`, `docs/observability.md`, `docs/runbook-restore.md`, `docs/testing.md` (new); `docs/security.md` (extended, §1-§6, plus the rate-limiter bug write-up added in §3).
- `package.json` — `overrides` (multer/lodash patched versions), `typecheck` script, `prom-client` dependency, `autocannon` + `@types/autocannon` devDependencies (both actually installed — confirmed via `node_modules/.bin/autocannon`).
- `prisma/schema.prisma` — `binaryTargets` addition (generator-only, no migration).

**Rate-limiter scoping fix (Bugs Fixed #9):**
- `src/common/constants.ts` — added `AUTH_THROTTLE_METADATA_KEY`.
- `src/common/decorators/auth-throttle.decorator.ts` — `AuthThrottle()` now also stamps that metadata key via `SetMetadata`.
- `src/app.module.ts` — `ThrottlerModule.forRootAsync` now injects `Reflector` too; the `auth` throttler's config entry gained a `skipIf` checking that metadata key.

**Tests added this session:** `test/account-purge.e2e-spec.ts`, `test/graceful-degradation.e2e-spec.ts`, `test/metrics.e2e-spec.ts`, `test/rate-limiting.e2e-spec.ts`, `src/infra/throttler/redis-throttler-storage.service.spec.ts`, `src/infra/metrics/route-normalizer.spec.ts`, `src/common/bootstrap/trust-proxy.spec.ts`, `src/modules/notifications/delivery/log-redaction.spec.ts`, `src/modules/insights/insights.service.spec.ts`. Also extended: `test/phase8.e2e-spec.ts` (journal unlock coverage), `test/notifications.e2e-spec.ts` (delivery-log ownership coverage).

---

## Environment

### Required environment variables

Full annotated list in `.env.example` (copy to `.env` for local dev). All
validated by zod at boot (`src/config/env.validation.ts`) — **the app
refuses to start if anything is missing or malformed.**

| Var | Required | Default | Notes |
|---|---|---|---|
| `NODE_ENV` | no | `development` | |
| `PORT` | no | `3000` | |
| `LOG_LEVEL` | no | `info` | |
| `LOG_PRETTY` | no | `true` | |
| `DATABASE_URL` | **yes** | — | Prisma connection string |
| `REDIS_URL` | **yes** | — | |
| `JWT_ACCESS_SECRET` | **yes** | — | ≥32 chars |
| `JWT_REFRESH_SECRET` | **yes** | — | ≥32 chars |
| `JWT_ACCESS_TTL` | no | `15m` | |
| `JWT_REFRESH_TTL` | no | `30d` | |
| `CORS_ORIGINS` | no | `http://localhost:3000` | comma-separated |
| `TRUST_PROXY_HOPS` | no | `0` | see Design Decision #10 |
| `RATE_LIMIT_TTL` / `RATE_LIMIT_LIMIT` | no | `60` / `120` | global bucket |
| `AUTH_RATE_LIMIT_TTL` / `AUTH_RATE_LIMIT_LIMIT` | no | `60` / `10` | auth-route bucket |
| `FCM_PROJECT_ID` / `FCM_CLIENT_EMAIL` / `FCM_PRIVATE_KEY` | no | empty | absent ⇒ no-op adapter |
| `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` / `VAPID_SUBJECT` | no | empty | absent ⇒ no-op adapter |
| `GOOGLE_CLIENT_ID` | no | empty | absent ⇒ `/auth/google` returns 503 |
| `PASSWORD_RESET_TTL_MINUTES` | no | `30` | |
| `PASSWORD_RESET_URL_BASE` | no | `http://localhost:5173/reset-password` | |
| `ACCOUNT_DELETION_SLA_DAYS` | no | `30` | |
| `LOGIN_MAX_ATTEMPTS` | no | `5` | |
| `LOGIN_ATTEMPT_WINDOW_SECONDS` | no | `900` | |
| `LOGIN_LOCKOUT_BASE_SECONDS` | no | `30` | |
| `LOGIN_LOCKOUT_MAX_SECONDS` | no | `3600` | |
| `JOURNAL_PHOTO_STORAGE_DIR` | no | `./data/journal-photos` | |
| `CYCLE_PREDICTION_WINDOW_SIZE` | no | `6` | **⚠ present in `env.validation.ts`, missing from `.env.example` — a small known doc gap, has a working default so not blocking** |

### Installation steps

```bash
git clone <this repo>   # no remote is configured yet — see Git Status
cd WomanApp
cp .env.example .env    # edit secrets as needed
npm install              # runs `prisma generate` via postinstall
```

Docker Desktop must be running for the docker-compose services. **Known
environment quirk this session**: Docker Desktop on this machine
occasionally stops running in the background silently; if `docker ps`
fails with a `dockerDesktopLinuxEngine` pipe error, start it via:
`powershell.exe -Command "Start-Process 'E:\Docker\Docker Desktop.exe'"`
and wait ~30-60s before retrying.

### Build commands

```bash
npm run build       # nest build → dist/
npm run typecheck   # tsc --noEmit (no dist output, fast)
```

### Run commands

```bash
docker compose up --build     # local dev: api + postgres:16 + redis:7, hot-reload
# — or, without Docker —
docker compose up -d postgres redis   # just the datastores
npm run start:dev                      # app on the host, watches for changes
```

Migrations/seed (against whichever Postgres is running):
```bash
npm run prisma:migrate   # prisma migrate dev — INTERACTIVE, needs a real TTY (see gotcha above)
npm run prisma:deploy    # prisma migrate deploy — non-interactive, applies pending migrations only
npm run prisma:seed      # idempotent
npx prisma migrate reset --force   # drop, recreate, migrate, and reseed from empty
```

### Test commands

```bash
npm test            # unit tests (*.spec.ts), Jest, ~4s
npm run test:cov     # unit tests with coverage report
npm run test:e2e     # e2e tests (*.e2e-spec.ts), needs REAL Postgres+Redis running, ~70-90s
npm run lint         # eslint, 0 warnings allowed
npm run lint:fix     # auto-fix
```

**Husky pre-commit hook** runs `lint-staged` (eslint --fix + prettier) on
every commit automatically.

---

## Testing

See `docs/testing.md` — the canonical, up-to-date reference for how to run
unit/e2e/load tests, current pass counts, and known e2e test-isolation
gotchas. This section summarizes it; if the two ever disagree, trust
`docs/testing.md` (it's the one meant to be kept current) and update this
section to match.

### Tests added this session

9 new spec files, 2 existing e2e files extended (see [Files
Modified](#files-modified)). Full list of test intent is in the relevant
[Bugs Fixed](#bugs-fixed) entries above (most new tests exist specifically
to prove one of those 9 bugs is fixed and stays fixed) —
`test/rate-limiting.e2e-spec.ts` is the newest, guarding Bug #9.

### Tests passing (last full run, this session)

```
Unit:  12 suites, 51 tests — all passing
E2E:   12 suites, 51 tests — all passing
```

Confirmed stable across two consecutive full `npm run test:e2e` runs (not
just one) after fixing Bug #9 and its own test-isolation follow-on — see
[Bugs Fixed #9](#bugs-fixed). Re-run `npm test` and `npm run test:e2e`
yourself before trusting these numbers if any code has changed since.

### Remaining failing tests

**None.** (Note: `test:e2e`'s full-suite run can occasionally show a
transient failure when run **concurrently with unrelated heavy Docker
build activity** or another manually-started instance of the app on the
same machine competing for the same Postgres/Redis containers — confirmed
resource contention, not a code bug, by re-running the affected suite in
isolation. If you see a failure only in the full run and not in isolation,
suspect contention first — but see `docs/testing.md` for a real
test-isolation bug this exact symptom pattern turned out to mask once, so
don't dismiss it without checking in isolation first.)

### Coverage status

`.spec.ts`-only coverage (via `npm run test:cov`) looks sparse for most
services — this is misleading, not a real gap: those services are
exercised by the 12 e2e suites instead (a separate Jest config,
`test:e2e`, not counted in the coverage report at all). Verified every
feature module has e2e coverage. The one genuine gap identified and
closed: `InsightsService`'s correlation math had zero unit tests (now 6,
in `insights.service.spec.ts`). See `docs/testing.md` for the full
coverage philosophy.

**Not done**: no combined unit+e2e coverage report was generated (Jest's
two configs don't merge coverage output automatically) — if "coverage
status" needs a single number, that'd require either merging `nyc`/`c8`
output from both runs or restructuring the e2e config to also emit
coverage into the same directory. Not attempted; low priority given e2e
already proves functional correctness for those paths.

### Load test

`scripts/load-test.js` exists, runs, and passes against a real
built-and-running instance:

```
GET /dashboard       — p50=8ms   p95~13ms  p99=15ms  (target p95 < 300ms) — PASS
GET /water/history   — p50=17ms  p95~22ms  p99=23ms  (target p95 < 800ms) — PASS
```

Full instructions (including the required `RATE_LIMIT_LIMIT` override for
the diagnostic run — see the note in `docs/testing.md` on why a
single-machine load test needs it) are in `docs/testing.md`.

---

## Current TODO

### High Priority (task 9 is now done — task 12 is the only remaining Phase 10 item)

1. **Phase 10 task 12 — final docs** (not started at all):
   - `docs/api-overview.md` — a human-readable summary of the API surface
     (this handoff's [APIs](#apis) section is a solid starting draft —
     consider extracting/expanding it rather than starting from scratch).
   - **Export the OpenAPI spec** to a committed file:
     `SwaggerModule.createDocument()` already runs in `main.ts` for the
     live `/api/docs` UI — add a small script or CI step that writes that
     same document to `openapi.json` (or `.yaml`) and commit it, so the
     spec is versioned alongside the code, not just served live.
   - **Environment matrix** (dev/staging/prod) — which env vars differ per
     environment, what "production" actually requires that dev doesn't
     (real FCM/VAPID/Google credentials, `TRUST_PROXY_HOPS=1`, a real
     `DATABASE_URL` with SSL, etc.). Cross-reference `docs/deployment.md`
     and `docs/security.md` rather than duplicating their content.
   - **`CHANGELOG.md`** — at minimum, one entry per phase (1 through 10),
     summarizing what shipped. The git log (`git log --oneline`) and this
     handoff's "Features completed" section are the source material.

### Medium Priority (real, tracked, but explicitly deferred by design — not urgent)

2. Add `CYCLE_PREDICTION_WINDOW_SIZE` to `.env.example` (has a working
   default, so not blocking, but the doc gap should be closed for
   completeness).
3. Consider whether `InsightsService`'s correlation math is worth
   refactoring into a pure function (like `cycle-prediction.engine.ts`)
   now that it has dedicated tests requiring heavy mocking — not urgent,
   the tests pass fine as-is, but future insight types will hit the same
   friction.
4. Wire a real deploy target into `.github/workflows/ci.yml`'s `deploy`
   job (currently an explicit, documented stub) once there's an actual
   hosting target (ECS/Cloud Run/K8s/etc.) and registry credentials.
5. Wire real cloud storage (S3/GCS/Azure Blob) into
   `.github/workflows/backup.yml` once credentials exist as repo secrets —
   currently uploads to GitHub Actions artifacts as a demonstration target
   only.
6. Now that the `auth`-throttler-scoping bug (Bugs Fixed #9) is fixed,
   `process.env.AUTH_RATE_LIMIT_LIMIT = '1000'` in the 8 pre-existing e2e
   spec files (`auth.e2e-spec.ts`, `water.e2e-spec.ts`, `cycles.e2e-spec.ts`,
   `dashboard-sync.e2e-spec.ts`, `notifications.e2e-spec.ts`,
   `phase8.e2e-spec.ts`, `phase9.e2e-spec.ts`, `account-purge.e2e-spec.ts`)
   is vestigial — it no longer works around anything, since those files'
   own routes were never actually meant to be gated by the `auth` bucket in
   the first place. Harmless to leave (raising an already-scoped-away
   bucket's limit does nothing), but could be cleaned up for hygiene.
   Deliberately left untouched this session per "don't rewrite working code
   you weren't asked to touch."

### Low Priority (out of scope by the original PRD, or deliberately deferred major upgrades)

7. The 20 remaining moderate-severity `npm audit` findings (all trace to
   `firebase-admin` 12.x's or NestJS 10.x's own dependency trees) —
   deliberately deferred; each needs a dedicated major-version-upgrade
   testing cycle of its own. Full reasoning in `docs/security.md` §6.
8. Explicitly out of scope per the original PRD (do not build unless
   asked): food database/barcode scanning, wearable integrations,
   community/social features.

---

## Known Issues

- **`prisma migrate dev` cannot run non-interactively** in this
  environment (requires a real TTY, refuses even with piped stdin). If you
  need a new migration, use `prisma migrate dev --name X --create-only`
  (doesn't apply, just generates the file) or the `prisma migrate diff`
  workaround documented in [Database](#database), then apply with `prisma
  migrate dev` (no flags, now non-interactive since the file already
  exists) or `prisma migrate deploy`.
- **Docker Desktop on this machine occasionally isn't running** — see
  [Installation steps](#installation-steps) for the exact restart command
  used successfully this session.
- **`e2e-tests` can show a transient failure under concurrent heavy Docker
  activity** on the same machine (confirmed resource contention, not a
  code bug — see [Testing](#testing)).
- **The GitHub Actions workflows have never actually run** — no git remote
  is configured, so `ci.yml`/`backup.yml` have only been validated for
  YAML syntax (`js-yaml` parse) and had their individual shell commands
  verified to work correctly when run manually/locally, never exercised by
  GitHub's actual runners end-to-end.
- **On Windows, `kill <bash-launched-PID>` does not reliably stop
  `npm run start:prod`/`start:dev`** — npm spawns node as a child process,
  and the shell's PID often isn't the one actually bound to the port,
  leaving a zombie process holding it (`EADDRINUSE` on the next start
  attempt looks like the new process failed, when actually the *old* one
  never died and is still answering requests — this caused real confusion
  mid-session when a config change appeared to have no effect, because the
  health check was silently hitting the stale process the whole time). To
  actually stop it: `netstat -ano | grep ":3000" | grep LISTENING` to find
  the real PID, then `taskkill //PID <pid> //F`. Also remember: `.env` is
  **not** auto-loaded by a plain `node dist/main.js` / fresh Bash-tool
  shell — Bash tool calls don't persist shell state between calls, so
  `.env` must be sourced (`set -a; source .env; set +a`) in the *same*
  command that starts the server, every time.
- **`.spec.ts`/`.e2e-spec.ts` file discovery is glob-based, not
  registry-based** — no other known issues there, but worth knowing: if you
  add a new e2e spec that manipulates shared Redis/Postgres state (rate
  limiter keys, BullMQ jobs, anything not scoped to a random per-test user
  id), it WILL interact with other suites since they share one real
  Postgres/Redis. See `docs/testing.md`'s "Known e2e test-isolation
  gotcha" section — this bit `test/rate-limiting.e2e-spec.ts` itself once
  (see [Bugs Fixed #9](#bugs-fixed)) before being fixed.

---

## Next Recommended Steps

Follow this exact order:

1. **Re-verify the current state before changing anything.** Run, in
   order: `npm install`, `npm run build`, `npm run lint`, `npm test`, then
   (with `docker compose up -d postgres redis` running)
   `npm run test:e2e`. Confirm everything still passes as described in
   [Testing](#testing) — if something's broken, stop and investigate
   before adding new code on top of an unknown-broken baseline.
2. **Do Phase 10 task 12** (final docs) as scoped in [Current TODO
   #1](#current-todo) — this is the only remaining item in the entire
   Phase 10 checklist.
3. **Commit the Phase 10 work.** The working tree has substantial
   uncommitted work already (see [Git Status](#git-status)) — this session
   was explicitly told **not** to commit without being asked (matching the
   established pattern all session: every prior phase was committed only
   on explicit user request, never proactively). Ask the user, or wait to
   be asked, before running `git add`/`git commit` — don't do it
   automatically just because TODO items got finished.
4. **After Phase 10 is fully committed**, there is no Phase 11 in the
   original spec (`backend-build-prompts.md`) — the 10 phases are the
   complete original scope. At that point, either: (a) consider this
   backend feature-complete per the original PRD and shift to
   frontend/integration work, or (b) revisit the Medium/Low priority items
   above if further backend hardening is wanted, or (c) wait for new
   requirements from the user.

---

## Git Status

- **Current branch**: `master` (only branch; no other branches exist).
- **No remote configured** — this is a fully local repository. If you need
  to push anywhere (e.g. to actually run the GitHub Actions workflows),
  you'll need to create a GitHub repo and add it as a remote first — ask
  the user before doing this (adding a remote and pushing is exactly the
  kind of action this project's own operating principles say to confirm
  first).
- **Last commit**: `4454488` — "feat: Phase 10 security/reliability
  hardening (part 1)" (covers tasks 1-4, 7, and the initial pass of what
  became tasks 3/11's groundwork).
- **Working tree has uncommitted changes** (this is the actual current
  state — do not assume a clean tree; re-run `git status --short` /
  `git diff --stat` yourself before trusting this list):
  ```
  Modified:  .gitignore, Dockerfile, docs/security.md, package.json,
             package-lock.json, prisma/schema.prisma, src/app.module.ts,
             src/common/constants.ts,
             src/common/decorators/auth-throttle.decorator.ts, src/main.ts
  New (untracked):  .github/, PROJECT_HANDOFF.md, docs/deployment.md,
             docs/observability.md, docs/runbook-restore.md,
             docs/testing.md, scripts/, src/infra/metrics/,
             src/modules/insights/insights.service.spec.ts,
             test/metrics.e2e-spec.ts, test/rate-limiting.e2e-spec.ts
  ```
  This represents **all of Phase 10 tasks 1-11, fully completed and
  verified, but not yet committed** — only task 12 (final docs) remains
  before the whole phase is done.

### Suggested commit message (when ready — do not commit without being asked)

Three commits would match the established one-commit-per-coherent-chunk
pattern this project has used every other phase (adjust based on what's
actually staged when you commit — these are starting drafts, not a rigid
requirement):

**Commit A** (CI/CD, backups, Docker fixes):
```
feat: Phase 10 hardening (part 2) - CI/CD, backups, Docker fixes

- Dependency vulnerability scanning: npm audit (production deps, gated at
  high) + Trivy image scan, wired into a new GitHub Actions CI pipeline
  (lint, typecheck, unit, e2e with real Postgres/Redis services,
  vulnerability scan, Docker build, deploy stub)
- Patched multer/lodash to fixed versions via npm overrides (0 high/critical
  in production deps, down from 7 high); 20 remaining moderate findings are
  tracked, deferred major-version upgrades (see docs/security.md)
- Automated daily Postgres backup workflow + pg_dump/pg_restore scripts,
  actually tested end-to-end (backup -> fresh scratch DB -> verified restore)
- Fixed two real Dockerfile bugs found while actually running the built
  image: deps stage never copied prisma/ (postinstall's prisma generate
  failed), and Prisma's query engine couldn't load at runtime on Alpine
  (missing openssl + wrong binaryTarget) - the container "booted" either
  way but could never reach Postgres, silently, per the app's own
  graceful-degradation design
- Verified statelessness for horizontal scaling (docs/deployment.md)

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>
```

**Commit B** (observability):
```
feat: Phase 10 hardening (part 3) - observability

- Prometheus metrics at /metrics: HTTP request duration/count (verifies
  the p95 targets), BullMQ queue depth, default process metrics
- Fixed a real bug: the metrics middleware used req.path, which is mount-
  relative (always "/") inside a forRoutes('*') middleware - every request
  was silently recorded under the same route label. Fixed to use
  req.originalUrl; caught only because the e2e test asserts label values,
  not just metric-name presence

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>
```

**Commit C** (test coverage, load test, rate-limiter fix):
```
feat: Phase 10 hardening (part 4) - test coverage, load test, rate-limiter fix

- Unit tests for InsightsService's mood-vs-cycle-phase correlation math -
  the one gap in "prediction/streak/insight math" coverage
- Load-test script (scripts/load-test.js, autocannon) verifying the p95
  targets against a real running instance: /dashboard ~13ms, /water/history
  ~22ms, both well within target
- Fixed a real bug the load test surfaced: @nestjs/throttler runs every
  named throttler against every route by default, so the strict `auth`
  rate-limit bucket (10 req/60s) was silently applied to every endpoint in
  the API, not just /auth/* routes - masked in every existing e2e spec by
  an unexplained AUTH_RATE_LIMIT_LIMIT=1000 override. Fixed with a
  Reflector-based skipIf so the auth bucket only applies where
  @AuthThrottle() is used. Regression-tested in
  test/rate-limiting.e2e-spec.ts (see docs/security.md for full writeup)

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>
```

### Suggested next branch (if applicable)

No branching strategy has been used so far (everything lands on `master`
directly) — no reason to change that now unless the user asks for one. If
task 12's work is substantial, a `phase-10-finish` branch merged back to
`master` when done would be reasonable, but only if the user wants
branches introduced — don't add process overhead unasked.

---

## Context Summary

*(For an AI assistant resuming this session with zero other context.)*

This is a from-scratch NestJS/TypeScript/PostgreSQL/Redis backend for a
women's wellness app, built phase-by-phase from a pre-written spec
(`backend-build-prompts.md`, present in the repo root — read it if you want
the *original* requirements in the user's own words, phase by phase). Ten
phases were specified; all ten have been substantially built across
multiple prior sessions (visible in git history: commits for Phase 1
through Phase 9 exist, then a big jump — Phase 10 started fresh in *this*
session with no memory of how Phases 4-9 were actually implemented, since
they happened in sessions this assistant wasn't present for).

**What actually happened this session, narratively:** The user asked to
continue Phase 10 (production-readiness hardening) starting from where a
prior session had left off (tasks 1-4 and 7 already done and committed as
`4454488`). This session worked through tasks 3 (had already started, kept
going), 5, 6, 8, 10, 11 to completion, then began task 9 and got
interrupted mid-way (autocannon partially added to package.json, load-test
script never written) to produce this handoff document instead.

**The defining pattern of this whole session**: nearly every "task" in the
Phase 10 checklist surfaced at least one *real, previously-unknown bug*
when actually exercised end-to-end (not just code-reviewed). This wasn't
incidental — it's the direct result of a deliberate working style: for
every claim ("the Dockerfile builds", "the metrics work", "the backup
restores correctly", "the app degrades gracefully when Redis is down"),
the actual mechanism was run for real (built a Docker image and ran a
container against the live docker-compose network; wrote an e2e test that
boots the full app against an *intentionally unreachable* Redis and proves
water/period logging still succeeds; took a real pg_dump backup and
restored it into a genuinely separate, empty scratch database and diffed
row counts; wrote an e2e test asserting the *actual label values* in
scraped Prometheus output, not just that metric names exist). Every one of
those verification steps caught something real that a more superficial
check would have missed — see the [Bugs Fixed](#bugs-fixed) section for
the full list of 8 (not small) issues found this way. If you continue this
project, **keep this pattern up**: don't trust that something works because
the code looks right or a shallow smoke test passed; run it for real,
against real dependencies, and assert on the actual observable output, not
just "no exception was thrown."

**The single most important thing to understand about this codebase's
security posture**: authentication is JWT-access-token + opaque-hashed-
refresh-token with rotation and family-wide reuse revocation (Phase 3,
untouched this session except for verification). Every route is
authenticated by default via a globally-registered guard; `@Public()` is
the explicit opt-out, used only for signup/login/health/metrics-style
endpoints. Journal content has a *second*, independent PIN-lock layer on
top of the JWT — this was the source of bug #1 above (writes bypassing it)
and is the kind of thing to be extremely careful about if you ever touch
journal-related code: every entry-touching route, including any new ones
you add, needs the same `assertUnlocked()` call.

**The single most important thing to understand about this codebase's
reliability posture**: the explicit, non-negotiable principle from the
original spec is "core logging must work even if Redis/notifications is
down." This is implemented via a consistent pattern repeated across the
codebase: any code path that touches Redis/BullMQ on a request that's
*not* fundamentally about Redis/notifications (i.e., any call *into*
`NotificationsService`, `DashboardCacheService`, or the rate limiter from
a water/period/etc. logging endpoint) wraps that call in a try/catch (or,
for the notifications engine specifically, a try/catch *plus* a timeout,
since "never throws" and "fails fast" are different guarantees — this
distinction was bug #4 above, and is worth re-reading if you add any new
BullMQ-touching code on a request path). When adding a new module that
calls into the notifications engine or the dashboard cache, this pattern
should be followed automatically — look at how `cycles.service.ts` or
`water.service.ts` call `notifications.schedule()` for the reference
pattern (fire it, don't await-and-propagate errors from it, since the
service itself already guarantees it won't throw — but if you're doing
something *new* and BullMQ-adjacent that isn't already covered by
`NotificationsService`'s own timeout wrapper, you need to add your own).

**A second, equally important lesson from this session, added in a
follow-on continuation**: Phase 10 task 9 (load-test script) surfaced a
9th real bug — `@nestjs/throttler`'s named throttlers (`default` and
`auth`) were designed as layered, always-on constraints that ALL apply to
EVERY route by default, not as mutually-exclusive buckets a route picks
between. `@AuthThrottle()` only told the permissive `default` bucket to
skip itself on auth routes; it never told every *other* route to skip the
strict `auth` bucket, so `auth`'s 10-req/60s limit was silently the
binding constraint on the **entire API**, not just `/auth/*`. This was
completely invisible to the test suite because every one of the 8
pre-existing e2e spec files independently set
`process.env.AUTH_RATE_LIMIT_LIMIT = '1000'` in its own setup — a
workaround for exactly this symptom, applied file by file, that
apparently never got traced back to its root cause. It only surfaced now
because the load-test script hits a plain, undecorated route
(`POST /water/logs`) with real HTTP requests and no such override. Fixed
via a Reflector-based `skipIf` on the `auth` throttler's config (see
[Bugs Fixed #9](#bugs-fixed) for full detail) and regression-tested in
`test/rate-limiting.e2e-spec.ts` — the one e2e spec that deliberately does
**not** set that override, to prove the real default is safe. **The
methodological lesson repeats**: this bug had been sitting in the codebase
since whenever the Redis-backed throttler was introduced (Phase 10 task
3), silently rate-limiting production traffic to 10 requests per route per
minute, and no amount of code review or "does `/metrics` return 200"-style
manual checking would have caught it — only firing real, undecorated
requests at real volume did.

**Where to find the "why" for anything not obvious**: this codebase is
unusually well-documented with *rationale*, not just description — every
non-obvious file has a doc comment explaining *why* a particular approach
was taken, and `docs/*.md` contains deeper dives for cross-cutting
concerns (data model, offline sync, security, deployment, observability,
restore procedure). Before re-deriving an answer to "why does this work
this way," grep the relevant file's doc comments and the `docs/` directory
first — the answer is very likely already written down, including the
tradeoffs considered and rejected.

**What's genuinely unfinished, in priority order**: (1) the four
final-docs deliverables (task 12) — not started at all, the only
remaining item in the whole Phase 10 checklist; (2) committing all of
this — deliberately not done, per the established "only commit when
explicitly asked" pattern that has held for every phase in this project's
history. Do not skip step (2) just because it's easy — the user has been
consistent about wanting to approve commits explicitly, and no commit has
been made for any of Phase 10's work yet, tasks 1-11 included.

---

## Resume Prompt

Copy-paste this into a new chat to continue:

```
Read PROJECT_HANDOFF.md in this repository (E:\SkillToActions\WomanApp)
first, in full, before making any changes. It contains the complete state
of a NestJS/TypeScript/PostgreSQL/Redis backend project: what's built,
what's in progress, every architectural decision and why, every bug found
and fixed this session and why the fix works, and an exact prioritized
TODO list.

Before touching any code:
1. Understand the existing architecture from the handoff doc and the
   docs/ directory it points to (docs/data-model.md, docs/security.md,
   docs/deployment.md, docs/observability.md, docs/offline-sync.md,
   docs/runbook-restore.md) — don't re-derive decisions that are already
   documented with their rationale.
2. Verify the current state actually works before adding anything: run
   npm install, npm run build, npm run lint, npm test, then (with
   `docker compose up -d postgres redis` running) npm run test:e2e.
   Confirm this matches what the handoff document describes (12 e2e
   suites, 51 tests, all passing).

Then continue exactly from the "Current TODO" section's High Priority
item: Phase 10 task 12 (final docs: api-overview.md, an exported OpenAPI
spec file, an environment matrix, and CHANGELOG.md) — this is the only
remaining item in the entire Phase 10 checklist; tasks 1-11 are all done
and verified.

Ground rules for how to work on this codebase:
- Preserve the existing coding style exactly (doc-comment conventions
  explaining "why" not "what"; no comments on obvious code; the
  established file/module structure per feature module described in the
  handoff's "Backend Architecture" section).
- Do not rewrite or refactor working code you weren't asked to touch, even
  if you'd have done it differently — this codebase has been built
  incrementally with deliberate, documented tradeoffs; changing something
  without understanding why it's that way is how regressions happen here.
- If you're about to make an architectural decision (not just implement an
  already-decided approach), explain it and your reasoning BEFORE writing
  the code, the same way the "Important Design Decisions" section
  documents every prior one.
- Follow the verification discipline this project has used throughout:
  don't claim something works because the code looks right — actually run
  it (build the Docker image and run a container, boot the app against
  real or intentionally-broken dependencies, take a real backup and
  restore it, etc.) and assert against real observable output. Nearly
  every bug found in this project so far (see "Bugs Fixed" in the handoff)
  was caught exactly this way, not by code review.
- Do NOT commit anything to git without being explicitly asked to. The
  working tree currently has substantial uncommitted, verified work from
  Phase 10 (see the handoff's "Git Status" section for exactly what and
  suggested commit messages) — leave it staged/uncommitted until the user
  asks you to commit it.

Start by reading PROJECT_HANDOFF.md, then report back a brief summary of
the current state and your plan before writing any code.
```
