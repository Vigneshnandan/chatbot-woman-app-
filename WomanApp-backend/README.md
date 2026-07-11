# Women's Wellness Super App — Backend

Unified backend serving **both** the Android app and the responsive web app from
one codebase and one data model (cycle tracking, hydration, mood/sleep, journal,
calendar, diet, fitness, beauty care, and cross-module insights).

Built as a **modular monolith** with NestJS + TypeScript, PostgreSQL, and Redis.
This repository is being built phase-by-phase; **Phase 1 (scaffolding &
foundations)** through **Phase 9 (diet, fitness, beauty & insights)** are
implemented. **Phase 10 (security hardening, privacy, testing & deployment)**
is the next planned build phase.

---

## Tech stack

| Concern            | Choice                                             |
| ------------------ | -------------------------------------------------- |
| Runtime / language | Node.js 20+, TypeScript (strict)                   |
| Framework          | NestJS (Express platform)                          |
| Database           | PostgreSQL 16 via Prisma ORM + migrations           |
| Cache / queues     | Redis 7, BullMQ (account purge, data export, notifications) |
| Auth               | JWT access + rotating/revocable refresh tokens, Google Sign-In, argon2id |
| Push               | FCM (Android) + Web Push/VAPID (browser), console fallback |
| LLM                | Groq API (primary) + Google Gemini (fallback)      |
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
   ├─ chatbot/              # AI chatbot (Groq/Gemini), tool-calling, safety filter, Redis cache, metrics (Phase 11)
   ├─ users/                # profile, data export, self-service deletion (Phase 3)
   ├─ notifications/        # category registry, scheduling, delivery, prefs (Phase 4)
   ├─ cycles/               # period/symptom logs, predictions, calendar, stats (Phase 5)
   ├─ water/                # goals, logs, gamification, history (Phase 6)
   ├─ dashboard/            # card aggregation + short cache (Phase 7)
   ├─ sync/                 # batched offline sync + change cursor (Phase 7)
   ├─ calendar/             # events, recurrence, notes, virtual cycle entries (Phase 8)
   ├─ journal/              # private entries, lock sessions, search (Phase 8)
   ├─ mood-sleep/           # mood/sleep logs, history, dashboard cards (Phase 8)
   └─ diet, fitness, beauty, insights   # Phase 9 product modules
```

Every product module lives under `src/modules/<name>/`. Auth, Users,
Notifications, Cycles, Water, Dashboard, Sync, Calendar, Journal, Mood/Sleep,
Diet, Fitness, Beauty, and Insights are implemented. Phase 10 is the remaining
production-readiness pass (see `backend-build-prompts.md`).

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

## AI Chatbot

An in-app conversational AI assistant powered by **Groq API** (primary, running
`llama-3.3-70b-versatile`) with **Google Gemini** (`gemini-2.0-flash-exp`) as
automatic fallback.

```
POST /api/v1/chatbot/conversations          # create a conversation
GET  /api/v1/chatbot/conversations          # list conversation history
POST /api/v1/chatbot/conversations/:id/messages  # send a message → tool-calling + AI reply
POST /api/v1/chatbot/conversations/:id/confirm   # confirm a pending tool action
POST /api/v1/chatbot/conversations/:id/reject    # reject a pending tool action
POST /api/v1/chatbot/conversations/:id/flag      # flag a conversation for review
DELETE /api/v1/chatbot/conversations/:id         # soft-delete a conversation
```

### Features

- **Tool-calling** — the LLM can log water intake (`logWater`), log mood
  (`logMood`), and log symptoms (`logSymptom`) via structured function calls.
  Each tool action is **user-confirmed** before persisting; a pending action
  stays on the conversation until confirmed or rejected.
- **Safety filter** — crisis keywords (e.g. "I want to kill myself") are
  detected before any LLM call and return an immediate helpline response with a
  `safetyIntervention` flag. Medical disclaimers are appended when health
  topics are mentioned.
- **Redis caching** — the last 10 messages of a conversation are cached (24h
  TTL) to reduce DB reads; cache is invalidated on new messages and deletes.
- **Rate limiting** — `@ChatbotThrottle()` enforces configurable per-user
  limits (default 30 req/min) via dedicated Redis buckets.
- **Prometheus metrics** — `chatbot_messages_total`,
  `chatbot_tool_calls_total`, `chatbot_safety_interventions_total`,
  `chatbot_llm_latency_ms` (histogram).
- **Tier 2 vector context** — conversation embeddings stored in
  `ChatContextEmbedding` via a `pgvector` extension, enabling smart context
  retrieval across sessions.
- **Data export + purge** — chatbot conversations are included in account
  export (`ChatbotDataExporter`) and cascade-deleted on account purge.
- **WebSocket gateway** — real-time message streaming via Socket.IO
  (`/chatbot` namespace).
- **Client widget packages** — see `packages/web-widget/` (React) and
  `packages/mobile-widget/` (React Native) for embeddable chat UIs that
  connect to this backend.

### Provider disclosure

The chatbot uses **Groq (Llama 3.3 70B)** as its primary AI provider and
**Google Gemini 2.0 Flash** as fallback. Both disclosures are rendered in the
client widget packages and returned in the API response metadata.

---

## Notifications engine

- **Category registry:** modules register `NotificationCategoryDefinition`s
  (key, default enabled/frequency, quiet-hours policy) via the same
  factory-array extension pattern as `DataExporter`s. The 7 categories named
  in the Phase 4 spec (`water_reminder`, `period_approaching`,
  `ovulation_window`, `journal_reminder`, `routine_reminder`,
  `repurchase_reminder`, `custom_event_reminder`) are pre-registered — later
  phases add their own instead of editing this list.
- **Scheduling** (`NotificationsService.schedule/cancel/rescheduleForUser`,
  the engine's internal service-to-service API) supports two modes: a
  recurring **local time** (`"08:00"` + IANA timezone, computed DST-safe via
  `luxon` — see `next-fire-calculator.service.ts`) for daily reminders, or an
  absolute **`fireAt`** UTC instant for one-off, event-anchored reminders
  (e.g. a calendar reminder). Every public method is fire-and-forget by
  contract — it never throws, so a caller's core write path can't fail
  because the engine (or Redis) had a problem.
- Scheduling is keyed by `(userId, category, referenceId)` — singleton
  categories (water, period, ...) omit `referenceId`; categories with many
  concurrent instances per user (routine/repurchase/custom-event reminders)
  supply one, so re-scheduling replaces rather than duplicates.
- **Quiet hours** (default 22:00–07:00 local, overridable per category) are
  re-evaluated fresh at fire time against the user's *current* profile
  timezone — never decided at schedule time. `suppress` drops that firing
  (logged, schedule still advances); `defer` re-enqueues delivery for exactly
  quiet-hours-end.
- **Delivery** fans out to every registered FCM token / Web Push
  subscription via a common `PushChannelAdapter` interface; a user with none
  registered still gets one `console`-channel log entry, so firing is always
  observable. Both real adapters no-op (log only) when their keys are absent,
  mirroring Google Sign-In's graceful-degradation pattern from Phase 3.
- **Resilience:** BullMQ's own `attempts`/`backoff` covers infrastructure
  hiccups (the job handler throwing); an individual channel's delivery
  failure is caught and logged without retrying (retrying a dead FCM token
  doesn't help) or failing the job. Jobs that exhaust their attempts land in
  BullMQ's failed set (`removeOnFail: false`) — that's this engine's
  dead-letter queue.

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
(global + stricter auth + chatbot), optional FCM / VAPID push keys (absent keys fall
back to a no-op adapter), `GROQ_API_KEY` and `GEMINI_API_KEY` for the AI chatbot.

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
3. **Auth, profile & account lifecycle** ✅
4. **Notifications engine (centralized)** ✅
5. **Menstrual tracker** ✅
6. **Water tracker + gamification** ✅
7. **Dashboard, daily tips & offline sync** ✅
8. **Calendar, journal, mood & sleep** ✅
9.  **Diet, fitness, beauty & insights** ✅
10. Security hardening, privacy, testing & deployment ✅
11. **AI Chatbot** ✅ (current checkpoint)
