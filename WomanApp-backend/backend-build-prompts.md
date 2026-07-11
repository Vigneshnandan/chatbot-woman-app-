# Backend Build Prompts — Women's Wellness Super App

**Purpose:** Feed these prompts, one phase at a time, to a coding agent (VS Code Copilot Agent, Antigravity, Cursor, Claude Code, etc.) to build the unified backend that serves both the Android app and the responsive web frontend.

**How to use:**
1. Paste the **Global Context Block** at the start of every new agent session (or save it as a project rules / `AGENTS.md` / `.cursorrules` file so it's always in context).
2. Run phases **in order** — each phase assumes the previous ones are complete.
3. After each phase, ask the agent to run the tests it wrote and fix failures before moving on.

---

## 🔗 Global Context Block (prepend to every session)

```
You are building the backend for a women's wellness "Super App" (cycle tracking,
hydration, mood/sleep, journal, calendar, diet, fitness, beauty care) serving an
Android app and a responsive web app from ONE unified backend.

Core architectural principles (non-negotiable):
- One account, one data model: every module writes to a shared user profile and a
  common time-series data layer, enabling cross-module correlation insights later.
- Privacy-first: reproductive health data is highly sensitive. Encrypt at rest and
  in transit (TLS 1.2+), minimize data collection, strict access logging, no
  third-party sharing of health-category data. Design as if HIPAA-grade rules applied.
- Stateless API servers (session state in DB/cache only) for horizontal scaling.
- All timestamps stored in UTC; user timezone stored on profile; all scheduling and
  display logic is timezone-aware.
- Offline-tolerant clients: the API must support idempotent batched sync writes
  (client-generated UUIDs, last-write-wins or versioned conflict resolution) for
  water, mood, and period logs.
- RBAC in the API layer from day one (single "user" role for MVP, but the mechanism
  must exist).
- Performance targets: p95 < 300ms for standard read/write endpoints, < 800ms for
  aggregation/history endpoints.
- 99.5% uptime target; graceful degradation — core logging must work even if the
  notifications service is down.

Tech stack (adjust if I say otherwise): Node.js + TypeScript + NestJS (or Fastify),
PostgreSQL (with a time-series-friendly schema), Redis (cache + queues via BullMQ),
Prisma or TypeORM, JWT auth, Firebase Cloud Messaging for Android push, Web Push
(VAPID) for browsers, Docker for local dev, OpenAPI/Swagger auto-generated docs.

Conventions: REST API versioned under /api/v1, DTO validation on every endpoint,
consistent error envelope { code, message, details }, structured JSON logging,
unit + integration tests for every module, migrations for every schema change.
```

---

## Phase 1 — Project Scaffolding & Foundations

```
Set up the backend project from scratch:

1. Initialize a TypeScript Node.js project using NestJS with a modular monolith
   structure: src/modules/{auth, users, cycles, water, notifications, dashboard,
   calendar, journal, mood-sleep, diet, fitness, beauty, insights, sync} — create
   empty module folders now so the architecture is visible from day one.
2. Add tooling: ESLint + Prettier, husky pre-commit hooks, tsconfig strict mode,
   Jest for unit tests, Supertest for e2e tests.
3. Add docker-compose.yml with services: api, postgres:16, redis:7. Include a
   .env.example with all config keys (DB URL, JWT secrets, FCM key, VAPID keys,
   Redis URL, rate-limit settings).
4. Add a centralized config module (validated with zod or Joi at boot — the app
   must refuse to start with missing/invalid env vars).
5. Add global middleware/infrastructure: request-ID correlation, structured JSON
   logger (pino), global exception filter producing the { code, message, details }
   error envelope, helmet, CORS configured for a web origin allowlist, and a
   global rate limiter with stricter buckets reserved for auth routes.
6. Add /health and /ready endpoints (DB + Redis connectivity checks).
7. Set up OpenAPI/Swagger at /api/docs, auto-generated from decorators.
8. Write a README explaining how to run locally (docker compose up), run tests,
   and run migrations.

Acceptance criteria: `docker compose up` boots the API cleanly; /health returns
200; Swagger UI loads; lint and test scripts pass in CI-ready form.
```

---

## Phase 2 — Database Schema & Shared Data Layer

```
Design and implement the full database schema with Prisma (or TypeORM) migrations.
Create ALL tables now (even for later modules) so the unified data model is locked
in early, but only wire up repositories as modules are built.

Core tables:
- users: id (uuid), email (unique, citext), password_hash (nullable for
  Google-only accounts), google_id (nullable), created_at, deleted_at (soft
  delete), status.
- user_profiles: user_id FK, display_name, date_of_birth, avg_cycle_length
  (default 28), avg_period_length (default 5), height_cm, weight_kg (both
  optional), timezone (IANA string), unit_system (metric|imperial), locale.
- refresh_tokens: id, user_id, token_hash, device_info, expires_at, revoked_at,
  rotated_from — supports rotation and "log out of all devices".
- roles + user_roles: RBAC scaffolding (seed a "user" role).

Unified time-series layer:
- Design a consistent pattern for all log tables: client_generated_id (uuid,
  unique per user — for idempotent offline sync), user_id, occurred_at (timestamptz,
  UTC), created_at, updated_at, source (manual|sync), deleted_at.
- Log tables: period_logs (start/end/flow), symptom_logs (day + tag[]),
  water_logs (amount_ml), mood_logs (score, tags), sleep_logs (bedtime, wake_time,
  quality), meal_logs, weight_logs, exercise_logs, step_logs, journal_entries,
  beauty_routines + routine_steps + routine_completions + product_purchases,
  calendar_events (with recurrence rule field, RFC 5545 RRULE string).
- notification_preferences, scheduled_notifications, notification_delivery_log.
- daily_tips (content table) and user_streaks (module, current_streak,
  longest_streak, last_logged_date, gamification_stage).

Requirements:
- Composite indexes on (user_id, occurred_at) for every log table — these power
  the history/chart endpoints.
- CHECK constraints for enums (flow intensity, mood score range, etc.).
- A migration + seed script (seed daily_tips with ~30 sample tips, seed roles).
- An ERD or markdown doc (docs/data-model.md) explaining the schema and the
  offline-sync idempotency pattern.

Acceptance criteria: migrations run cleanly from empty DB; seed script works;
docs/data-model.md committed.
```

---

## Phase 3 — Authentication, Profile & Account Lifecycle

```
Implement the full auth module per these functional requirements:

1. Email/password signup with bcrypt or argon2 hashing (argon2id preferred),
   email format validation, and password strength rules.
2. Google Sign-In: verify Google ID tokens server-side, auto-create or link
   accounts by verified email.
3. Login issues a short-lived access JWT (15–30 min) + long-lived refresh token.
   Refresh tokens are stored hashed, rotated on every use, and revocable.
   Detect refresh-token reuse (stolen token) and revoke the whole token family.
4. Endpoints: POST /auth/signup, /auth/login, /auth/google, /auth/refresh,
   /auth/logout, /auth/logout-all ("log out of all devices").
5. Password reset: POST /auth/forgot-password issues a single-use, expiring OTP
   or secure link via email (abstract the mailer behind an interface; implement a
   console/dev mailer now, SMTP adapter later). POST /auth/reset-password consumes it.
6. Rate limiting + brute-force protection on all auth endpoints (per-IP and
   per-account counters in Redis, temporary lockout with exponential backoff).
7. Onboarding profile: GET/PATCH /users/me and /users/me/profile — date of birth,
   avg cycle length, avg period length, optional height/weight, timezone
   (auto-detected client-side, editable), unit system.
8. RBAC guard infrastructure: @Roles() decorator + guard; all routes default to
   authenticated "user" role.
9. Account lifecycle: DELETE /users/me triggers self-service deletion — schedule
   a hard purge/anonymization job (BullMQ, configurable SLA e.g. 30 days, with
   immediate soft-delete + session revocation). GET /users/me/export queues a
   full JSON data export job and returns it (privacy requirement from day one).
10. Access logging: audit log entries for login, logout, password change,
    deletion, export.

Write unit tests for token rotation/reuse detection and e2e tests for the full
signup → login → refresh → logout flow.

Acceptance criteria: full auth lifecycle works via Swagger; reuse of a rotated
refresh token revokes the session family; export and delete endpoints functional.
```

---

## Phase 4 — Notifications Engine (Centralized)

```
Build the shared, generic Notifications Engine that every module will plug into.
This is core infrastructure — build it once, module-agnostically.

1. Domain model: a notification "category" registry (water_reminder,
   period_approaching, ovulation_window, journal_reminder, routine_reminder,
   repurchase_reminder, custom_event_reminder). Modules register categories;
   the engine handles scheduling, preferences, delivery, and logging.
2. Scheduling service: schedule one-off and recurring notifications with a
   user-local time semantic ("8:00 AM in the user's timezone"). Store the local
   time + timezone and compute the next UTC fire time; recompute if the user's
   profile timezone changes. Use BullMQ delayed jobs backed by Redis.
3. User preferences API: GET/PATCH /notifications/preferences — per-category
   on/off, frequency, and quiet hours (default 22:00–07:00 local). Notifications
   landing in quiet hours are suppressed or deferred per category policy.
4. Delivery channels behind a common interface:
   - FCM adapter for Android push (device token registration endpoint:
     POST /notifications/devices).
   - Web Push (VAPID) adapter for browsers (subscription registration endpoint).
   Implement a no-op/console adapter for local dev when keys are absent.
5. Delivery + read-status logging into notification_delivery_log for internal
   engagement analytics (never exposed to end users). Endpoint for clients to
   report "opened" events.
6. Resilience: delivery failures retry with backoff; dead-letter queue; the
   engine being down must NOT block any core logging API (fire-and-forget
   enqueue with try/catch).
7. Internal API (service-to-service, in-process for the monolith):
   notificationsService.schedule(), .cancel(), .rescheduleForUser().

Acceptance criteria: a demo water reminder scheduled for a user in
Asia/Kolkata fires at the correct UTC instant; quiet hours suppress delivery;
preference toggles are respected; delivery logged.
```

---

## Phase 5 — Menstrual Tracker Module

```
Implement the Menstrual Tracker module — the highest-value module of the product.

1. Logging APIs:
   - POST/PATCH/DELETE /cycles/periods — log period start/end dates and flow
     intensity (light|medium|heavy|spotting). Validate overlapping periods.
   - POST /cycles/symptoms — multi-select symptom tags (cramps, headache,
     bloating, acne, tender_breasts, fatigue, cravings, etc. — keep the tag list
     in a constants file) loggable on ANY day, not just period days.
2. Prediction engine (pure, unit-testable service):
   - Predict next period start from a rolling average of the last 6 logged
     cycles (window size configurable via env/config).
   - Predict fertile window and ovulation day using standard calendar-method
     heuristics (ovulation ≈ next period − 14 days; fertile window ≈ ovulation
     −5 to +1 days).
   - Return a confidence level: "low" with <2 complete logged cycles, improving
     thereafter — the UI surfaces this to the user.
   - Every prediction response includes a disclaimer field: estimates, not
     medical diagnoses.
3. Calendar-view API: GET /cycles/calendar?month=YYYY-MM returns per-day
   classification for color coding: logged_period | predicted_period |
   fertile_window | ovulation_day | none, plus current cycle day number and
   phase (menstrual|follicular|ovulation|luteal).
4. History/statistics API: GET /cycles/stats — past cycle lengths, average
   length, variability (std dev), period length average. Must hit the <800ms
   aggregation target (use the (user_id, occurred_at) indexes).
5. Notifications integration: on each new period log or prediction update,
   (re)schedule "period approaching" (e.g., 2 days before predicted start) and
   "ovulation window" notifications through the Notifications Engine.
6. Offline sync support: all write endpoints accept client_generated_id and are
   idempotent (retrying the same UUID is a no-op returning the existing record).

Write thorough unit tests for the prediction engine (edge cases: 0/1/irregular
cycles, cycle-length outliers) and e2e tests for the calendar endpoint.

Acceptance criteria: log 3 cycles → predictions appear with rising confidence;
calendar endpoint returns correct color-coded classifications; reminders get
scheduled automatically.
```

---

## Phase 6 — Water Tracker Module (with Gamification)

```
Implement the Water Tracker — the high-frequency logging module that validates
the logging + notification pipeline.

1. Goal management: GET/PATCH /water/goal — daily intake goal with a sensible
   default (e.g., 2000ml), fully editable, stored in ml but returned in the
   user's unit system (ml/L or oz per profile setting; do conversions
   server-side in a shared units utility).
2. Logging: POST /water/logs — supports preset amounts (+250ml, +500ml) and
   custom amounts; idempotent via client_generated_id for offline sync;
   DELETE to undo a mistaken log.
3. Today view: GET /water/today — total intake, goal, percent progress, and the
   full gamification state (see below) in one call for the Dashboard.
4. Gamification service (generic — will be reused by other streaks later):
   - Track daily streaks in user_streaks (current streak, longest streak).
   - A visual companion progresses through defined stages (e.g., seed → sprout →
     bud → bloom) based on % of daily goal reached AND streak milestones
     (3, 7, 14, 30 days). Return { stage, streak, next_milestone } — the
     frontend renders the visuals; the backend owns the state machine.
   - Streak calculation must be timezone-aware: a "day" is the user's local day,
     not UTC.
5. History: GET /water/history?range=daily|weekly|monthly — chart-ready
   aggregated series (sum per day / per week / per month), <800ms target.
6. Notifications: default water-reminder schedule (e.g., every 2h inside waking
   hours, respecting quiet hours) created on first goal setup; user-editable via
   the Notifications preferences API.

Acceptance criteria: logging updates today-progress and streak correctly across
a simulated multi-day, multi-timezone test; history endpoint returns correct
aggregates; reminders scheduled through the shared engine.
```

---

## Phase 7 — Dashboard, Daily Tips & Offline Sync API

```
Implement the Dashboard aggregation layer and the batched offline-sync endpoint.

1. Card/widget architecture: the Dashboard is module-agnostic. Define a
   DashboardCardProvider interface (key, fetchData(userId), phase availability).
   Each module registers a provider; GET /dashboard composes all registered
   cards in one response. Adding Phase 2/3 cards later must require NO changes
   to the dashboard module itself.
2. Phase 1 cards to implement now:
   - water_today: progress + gamified companion state (from Phase 6).
   - cycle_status: current cycle day, phase, color-coded status, days until
     next predicted period (from Phase 5).
   - daily_tip: rotating tip/motivational message from the daily_tips table —
     deterministic per user per day (hash of user_id + date), no repeats within
     the last N tips.
3. Performance: parallelize card fetches; add a short per-user Redis cache
   (e.g., 30–60s) with cache invalidation hooks when a module writes new data,
   so pull-to-refresh reflects near-real-time state.
4. Offline sync endpoint: POST /sync/batch accepts an array of operations
   [{ module, op, client_generated_id, payload, occurred_at }] for water, mood,
   and period logs. Process idempotently, per-item success/failure results in
   the response (207-style), never all-or-nothing. Include a GET /sync/changes
   ?since=cursor endpoint so clients can pull server-side changes for
   multi-device consistency.
5. Document the sync contract in docs/offline-sync.md (idempotency keys,
   conflict policy = last-write-wins on updated_at, cursoring).

Acceptance criteria: GET /dashboard returns all three cards in <300ms warm;
replaying the same sync batch twice creates no duplicates; new logs invalidate
the dashboard cache.
```

---

## Phase 8 — Phase-2 Modules: Calendar, Journal, Mood & Sleep

```
Implement the three Phase-2 product modules on top of the existing foundation.

CALENDAR:
1. CRUD for events: title, description, start/end (timestamptz), all-day flag,
   reminder offsets (wired to the Notifications Engine), daily free-text notes.
2. Recurring events via RFC 5545 RRULE strings; expand occurrences server-side
   for a requested range (GET /calendar?from=&to=).
3. Predicted period/ovulation entries appear in calendar responses as
   READ-ONLY virtual entries sourced LIVE from the Menstrual Tracker prediction
   service — never duplicated/persisted into calendar_events.
4. GET /calendar/upcoming for the Dashboard card; register an upcoming_events
   DashboardCardProvider.

JOURNAL:
1. CRUD for entries: free text, optional mood tag, optional photo attachment
   (store via a storage abstraction — local disk adapter for dev, S3-compatible
   adapter interface for prod; store only object keys in DB).
2. Structured "gratitude" entry type: three gratitude items, validated.
3. Module-specific lock support: endpoints to set/verify a Journal PIN
   (hashed, attempt-limited with lockout). Biometric verification happens
   client-side, but the API exposes a journal-lock session token: journal read
   endpoints require a recent successful PIN/biometric unlock token in addition
   to the normal JWT.
4. Full-text search over entries (Postgres tsvector) — GET /journal/search?q=.
5. Entries are private by default; NO sharing endpoints in this release.

MOOD & SLEEP:
1. POST /mood/logs — daily mood on a 1–5 scale plus optional emoji/tag set;
   idempotent, offline-sync enabled (add to /sync/batch supported modules).
2. POST /sleep/logs — bedtime, wake time, quality rating (1–5); compute
   duration server-side; handle cross-midnight and timezone correctness.
3. Trend endpoints: GET /mood/history and /sleep/history (chart-ready, <800ms).
4. Register mood_today and sleep_last_night DashboardCardProviders.
5. Journal reminder + custom event reminder categories registered in the
   Notifications Engine.

Acceptance criteria: recurring event expansion correct across DST boundaries;
journal endpoints reject access without a valid unlock token; predicted cycle
entries appear in calendar range responses without existing in the events table;
mood/sleep history charts return correct series.
```

---

## Phase 9 — Phase-3 Modules: Diet, Fitness, Beauty Care & Insights

```
Implement the data-heavy Phase-3 modules and the cross-module Insights layer.

DIET PLANNER:
1. Manual meal logging: meal name (free text), estimated calories, optional
   macros (protein/carbs/fat), meal type (breakfast/lunch/dinner/snack), against
   a user-set daily calorie goal. NO food database or barcode scanning — out of
   scope by PRD.
2. Weight tracker: POST /weight/logs + GET /weight/history trend series.
3. BMI endpoint: computed from profile height + latest weight, with standard
   WHO category labels and a non-diagnostic disclaimer field.
4. GET /diet/today summary (calories consumed vs goal) + Dashboard card.

FITNESS TRACKER:
1. Manual exercise logging: type (from a constants list + free text), duration,
   intensity (low/med/high); estimate calories burned via MET values table
   (document the formula in code comments).
2. Manual daily step-count entry (one editable value per local day). Design the
   step_logs `source` column so a future wearable import (Phase 4) can coexist
   with manual entries without schema changes.
3. History/trends: exercise frequency and estimated calories burned per
   week/month + Dashboard card.

BEAUTY CARE:
1. User-defined routines (skincare/haircare) composed of ordered custom steps;
   CRUD for routines and steps; log routine completions (streak-enabled via the
   shared gamification service).
2. Routine reminders via the shared Notifications Engine (routine_reminder
   category, per-routine schedule).
3. Product repurchase reminders: user logs product + purchase date + estimated
   duration days → engine schedules a "runs out in ~X days" notification.

INSIGHTS LAYER (FR-X.1):
1. A nightly BullMQ job per active user computes simple, non-diagnostic
   correlations once minimum data thresholds are met (e.g., ≥3 cycles + ≥30 mood
   logs): mood vs cycle phase, energy/symptoms in the days before period,
   steps vs mood, diet vs weight trend.
2. Store computed insights in an insights table { user_id, type, statement,
   evidence_window, computed_at }; every statement is phrased as an observed
   pattern ("you've logged lower mood during your luteal phase in the last 3
   cycles"), never a diagnosis, with a disclaimer field.
3. GET /insights + an insights Dashboard card. Insights are recomputed, never
   shown stale beyond N days.

Acceptance criteria: all ten modules live; BMI and calorie-burn math unit-tested;
repurchase reminder fires at the right local time; the insights job produces at
least the mood-vs-cycle-phase correlation on seeded test data.
```

---

## Phase 10 — Security Hardening, Privacy Compliance, Testing & Deployment

```
Production-readiness pass across the whole codebase.

SECURITY & PRIVACY:
1. Audit every endpoint: authenticated by default, RBAC guard applied, DTO
   validation complete, no mass-assignment, ownership checks (a user can only
   ever touch rows where user_id = their own).
2. Encryption at rest: enable pgcrypto/column-level encryption (or document the
   managed-DB disk-encryption requirement) for journal entries and symptom data;
   verify no health data ever appears in logs (add a log-redaction test).
3. Verify: TLS-only config, secure/HttpOnly cookie options where used, secrets
   only from env, rate limits on auth, refresh-token reuse detection, "log out
   of all devices".
4. Finalize the data-export job (complete JSON of every table for the user) and
   the deletion job (hard purge/anonymization within the SLA, including object
   storage attachments and notification tokens). Write an e2e test proving a
   deleted user's data is gone.
5. Add dependency + vulnerability scanning (npm audit / Snyk / Trivy for the
   Docker image) to CI.

RELIABILITY & OPERATIONS:
6. Automated daily Postgres backups (document + script) and a tested restore
   procedure (write docs/runbook-restore.md).
7. Graceful degradation test: kill Redis/notifications worker in a test and
   prove water/period logging still succeeds.
8. Observability: request metrics (latency histograms per route to verify the
   p95 targets), queue depth metrics, error-rate alerts; expose /metrics
   (Prometheus format).

TESTING & CI/CD:
9. Raise coverage: unit tests for all prediction/streak/insight math; e2e suites
   per module; a load-test script (k6 or autocannon) hitting dashboard and
   history endpoints to validate p95 < 300ms / < 800ms locally.
10. GitHub Actions (or equivalent) pipeline: lint → typecheck → unit tests →
    e2e tests (spun-up Postgres/Redis services) → vulnerability scan → Docker
    build → deploy step stub.
11. Production Dockerfile (multi-stage, non-root user), config for running
    migrations on deploy, horizontal-scaling notes (stateless verification:
    grep for any in-process session/state usage).
12. Final docs: docs/api-overview.md, updated OpenAPI spec export, environment
    matrix (dev/staging/prod), and a CHANGELOG.

Acceptance criteria: CI pipeline green end-to-end; load test meets latency
targets; deletion e2e proves full purge; runbooks committed.
```

---

## Appendix — Tips for Driving the Agent

- **One phase per session/PR.** Keep diffs reviewable; commit after each phase.
- **Ask for a plan first.** Prepend "Before writing code, list the files you will create/modify and wait for my OK" if your agent supports it.
- **Regression guard.** After each phase, run: `pnpm lint && pnpm test && pnpm test:e2e` and paste failures back to the agent.
- **Swap the stack freely.** If you prefer Python (FastAPI + SQLAlchemy + Celery) or Go, change the Global Context Block once — the phase prompts are stack-agnostic in intent.
- **Out of scope (don't let the agent build these):** food database/barcode scanning, wearable integrations, community/social features — all explicitly deferred by the PRD.
