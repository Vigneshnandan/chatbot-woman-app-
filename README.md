# Women's Wellness Super App — Backend

Unified backend serving **both** the Android app and the responsive web app from
one codebase and one data model (cycle tracking, hydration, mood/sleep, journal,
calendar, diet, fitness, beauty care, and cross-module insights).

Built as a **modular monolith** with NestJS + TypeScript, PostgreSQL, and Redis.
This repository is being built phase-by-phase; **Phase 1 (scaffolding &
foundations)**, **Phase 2 (database schema & shared data layer)**, and
**Phase 3 (authentication, profile & account lifecycle)** are complete.

---

## Tech stack

| Concern            | Choice                                             |
| ------------------ | -------------------------------------------------- |
| Runtime / language | Node.js 20+, TypeScript (strict)                   |
| Framework          | NestJS (Express platform)                          |
| Database           | PostgreSQL 16 via Prisma ORM + migrations           |
| Cache / queues     | Redis 7, BullMQ (account purge + data export jobs) |
| Auth               | JWT access + rotating/revocable refresh tokens, Google Sign-In, argon2id |
| Push               | FCM (Android) + Web Push/VAPID (browser), Phase 4  |
| Logging            | pino (structured JSON) via `nestjs-pino`           |
| API docs           | OpenAPI/Swagger, auto-generated from decorators    |
| Config             | `@nestjs/config` + **zod** validation at boot      |
| Tests              | Jest (unit) + Supertest (e2e)                       |
| Container          | Docker (multi-stage) + docker-compose              |

---

## Architecture at a glance

```
src/
├─ main.ts                  # bootstrap: helmet, CORS, versioning, Swagger, pipes
├─ app.module.ts            # wires config, logging, throttling, infra, features
├─ config/                  # zod-validated env + namespaced typed config
├─ common/                  # cross-cutting: request-id, error envelope, logger,
│                           #   throttle decorator, shared DTOs
├─ infra/                   # shared clients: Prisma, Redis, BullMQ, audit log
├─ health/                  # /health (liveness) + /ready (DB+Redis readiness)
└─ modules/
   ├─ auth/                 # signup/login/Google, JWT rotation, RBAC guards (Phase 3)
   ├─ users/                 # profile, data export, self-service deletion (Phase 3)
   └─ cycles, water, notifications, dashboard, calendar, journal,
      mood-sleep, diet, fitness, beauty, insights, sync   # later phases
```

Every product module lives under `src/modules/<name>/`. Auth and Users are fully
implemented (Phase 3); the rest are placeholders so the full architecture is
visible from day one — each is filled in by a later phase (see
`backend-build-prompts.md`).

### Conventions

- **API versioning:** all endpoints under `/api/v1` (probes excepted).
- **Error envelope:** every failure returns
  `{ error: { code, message, details }, timestamp, path, requestId }`.
- **Validation:** DTO validation on every endpoint (global `ValidationPipe`,
  `whitelist` + `forbidNonWhitelisted`).
- **Correlation:** every request carries an `x-request-id` (inbound-honored or
  generated) threaded through logs and echoed on the response.
- **Config safety:** the app **refuses to start** with missing/invalid env vars.
- **Privacy:** secrets/PII redacted from logs; unexpected errors never leak
  internals to clients.

---

## Authentication

- **Every route is authenticated by default.** `JwtAuthGuard` is a global
  guard (registered from `AuthModule`, not `AppModule` — Nest treats
  `APP_GUARD` as global regardless of which module declares it); opt a route
  out explicitly with `@Public()`.
- **Access tokens** are short-lived JWTs (roles embedded, default 15m).
  **Refresh tokens** are opaque random secrets, hashed (SHA-256) and stored in
  `refresh_tokens` — the DB row is always the source of truth for validity.
- **Rotation + reuse detection:** every refresh rotates the token (old one
  revoked, new one issued, linked via `rotated_from_id`). Presenting an
  already-rotated (or already-revoked) token is treated as theft: the whole
  token *family* is revoked in one atomic, race-safe update.
- **RBAC:** `@Roles('admin')` + `RolesGuard` check the roles embedded in the
  access token. Only the seeded `user` role exists for MVP, but the mechanism
  is in place.
- **Brute-force protection:** `@AuthThrottle()` applies a strict per-IP bucket
  to every `/auth/*` route; `LoginThrottleService` additionally tracks
  per-account failures in Redis with exponential-backoff lockout, checked
  *before* any password verification.
- **Google Sign-In / FCM / VAPID all degrade gracefully** when unconfigured
  (`GOOGLE_CLIENT_ID` / FCM keys / VAPID keys absent) — the relevant endpoint
  responds `503` rather than the process crashing at boot.
- **Account lifecycle:** `DELETE /users/me` soft-deletes immediately and
  revokes every session, then schedules a BullMQ delayed job that hard-purges
  the account (cascade-deletes every related row) after the configured SLA.
  `GET /users/me/export` enqueues and awaits a BullMQ job that fans out to a
  registry of `DataExporter`s (one per module) and returns the combined JSON.

---

## Prerequisites

- [Docker](https://www.docker.com/) + Docker Compose (recommended path), **or**
- Node.js 20+ and local PostgreSQL 16 / Redis 7 for the bare-metal path.

---

## Quick start (Docker — recommended)

```bash
# 1. Create your local env file
cp .env.example .env      # then edit secrets as needed

# 2. Boot API + Postgres + Redis
docker compose up --build
```

Then:

- API base URL: <http://localhost:3000/api/v1>
- Liveness:     <http://localhost:3000/health>  → `200 { "status": "ok", ... }`
- Readiness:    <http://localhost:3000/ready>   → checks Postgres + Redis
- Swagger UI:   <http://localhost:3000/api/docs>

The `api` service hot-reloads on changes to `src/` (mounted as a volume). Stop
with `Ctrl+C`; run `docker compose down -v` to also remove the DB/Redis volumes.

## Quick start (local, without Docker)

```bash
cp .env.example .env       # point DATABASE_URL / REDIS_URL at your local services
npm install
npm run start:dev
```

> The app boots even if Postgres/Redis are temporarily unreachable (graceful
> degradation) — `/health` stays green; `/ready` reports the dependency status.

---

## Environment variables

All config is centralized and **validated with zod at boot**
(`src/config/env.validation.ts`). See [`.env.example`](.env.example) for the full
annotated list. Key groups: core (`NODE_ENV`, `PORT`), logging, `DATABASE_URL`,
`REDIS_URL`, JWT secrets/TTLs, `CORS_ORIGINS` allowlist, rate-limit buckets
(global + stricter auth), and optional FCM / VAPID push keys (absent keys fall
back to a no-op adapter in later phases).

Generate strong JWT secrets:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
```

---

## Scripts

| Command               | Description                                    |
| --------------------- | ---------------------------------------------- |
| `npm run start:dev`   | Watch-mode dev server                          |
| `npm run build`       | Compile TypeScript to `dist/`                  |
| `npm run start:prod`  | Run compiled build                             |
| `npm run lint`        | ESLint (0 warnings allowed)                    |
| `npm run format`      | Prettier write                                 |
| `npm test`            | Unit tests (Jest)                              |
| `npm run test:cov`    | Unit tests with coverage                       |
| `npm run test:e2e`    | End-to-end tests (Supertest)                   |

A husky `pre-commit` hook runs `lint-staged` (ESLint + Prettier on staged files).

---

## Health & readiness

| Endpoint  | Type      | Checks                                    |
| --------- | --------- | ----------------------------------------- |
| `/health` | liveness  | process is up (no dependencies touched)   |
| `/ready`  | readiness | Postgres **and** Redis connectivity       |

`/health` is safe for aggressive orchestrator liveness probes; `/ready` gates
traffic in a load balancer.

---

## Database & migrations

Schema, migrations, and seed data are managed with **Prisma**
([`prisma/schema.prisma`](../prisma/schema.prisma)). See
[`docs/data-model.md`](docs/data-model.md) for the full schema rationale — the
unified time-series log pattern every module builds on, and the offline-sync
idempotency contract.

```bash
npm run prisma:migrate    # create + apply a new migration in dev
npm run prisma:deploy     # apply pending migrations only (CI/prod)
npm run prisma:seed       # seed RBAC roles + ~30 daily tips (idempotent)
npm run prisma:studio     # browse the DB in Prisma Studio
npx prisma migrate reset  # drop, recreate, migrate, and reseed from empty
```

The Prisma Client is regenerated automatically on `npm install`
(`postinstall`) and after every migration.

---

## Testing

```bash
npm test           # unit tests (config validation, etc.)
npm run test:e2e   # boots the app; asserts /health, request-id, error envelope
```

E2E tests do not require running Postgres/Redis — the app tolerates their
absence at boot, so the HTTP surface can be tested in isolation. Tests are
structured to be CI-ready (see Phase 10 for the full GitHub Actions pipeline).

---

## Project phases

This backend is built in ordered phases (see
[`backend-build-prompts.md`](backend-build-prompts.md)):

1. **Scaffolding & foundations** ✅
2. **Database schema & shared data layer** ✅
3. **Auth, profile & account lifecycle** ✅ (this phase)
4. Notifications engine
5. Menstrual tracker
6. Water tracker + gamification
7. Dashboard, daily tips & offline sync
8. Calendar, journal, mood & sleep
9. Diet, fitness, beauty & insights
10. Security hardening, privacy, testing & deployment
