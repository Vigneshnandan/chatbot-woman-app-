# API Overview

Base URL: `http://localhost:3000` (dev) / your deployed host (prod)  
All domain endpoints are versioned under `/api/v1`.  
Live interactive docs: `GET /api/docs` (Swagger UI, disabled in `NODE_ENV=production` builds).

## Authentication

All endpoints except those marked **public** require a Bearer JWT in the `Authorization` header:

```
Authorization: Bearer <accessToken>
```

Access tokens expire in `JWT_ACCESS_TTL` (default 15 minutes). Obtain a fresh pair via
`POST /api/v1/auth/refresh`. Auth endpoints share a stricter rate-limit bucket
(10 req / 60s per IP by default — `AUTH_RATE_LIMIT_LIMIT`); all other endpoints use the
global bucket (120 req / 60s per IP — `RATE_LIMIT_LIMIT`).

### Error envelope

Every non-2xx response returns:

```json
{
  "error": {
    "code": "SNAKE_CASE_CONSTANT",
    "message": "Human-readable explanation.",
    "details": {}
  }
}
```

---

## Endpoint Reference

### Infrastructure (root — no `/api/v1` prefix)

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| GET | `/health` | public | Liveness probe. Returns `{ status: "ok" }`. |
| GET | `/ready` | public | Readiness probe — checks Postgres and Redis connectivity. |
| GET | `/metrics` | public | Prometheus scrape endpoint. **Network-restrict in production** (see `docs/observability.md`). |

---

### Auth — `POST /api/v1/auth/*`

Rate-limited to **10 req / 60s per IP** (`@AuthThrottle()`).

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| POST | `/auth/signup` | public | Create an account (email + password). Returns `{ accessToken, refreshToken }`. |
| POST | `/auth/login` | public | Log in with email + password. Returns `{ accessToken, refreshToken }`. Exponential per-IP and per-account lockout after `LOGIN_MAX_ATTEMPTS` failures. |
| POST | `/auth/google` | public | Verify a Google ID token server-side. Returns `{ accessToken, refreshToken }`. Requires `GOOGLE_CLIENT_ID` — returns 503 if not configured. |
| POST | `/auth/refresh` | public | Rotate a refresh token. Old token is immediately invalidated (single-use). Returns a new `{ accessToken, refreshToken }` pair. |
| POST | `/auth/logout` | JWT | Revoke a single refresh token (this device). |
| POST | `/auth/logout-all` | JWT | Revoke every refresh token for the account (all devices). |
| POST | `/auth/forgot-password` | public | Request a password-reset link. Always responds 204 — identical for known and unknown emails to avoid account enumeration. |
| POST | `/auth/reset-password` | public | Consume a single-use reset token and set a new password. Tokens expire in `PASSWORD_RESET_TTL_MINUTES` (default 30). |

---

### Users — `/api/v1/users`

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| GET | `/users/me` | JWT | Current account merged with onboarding profile. |
| PATCH | `/users/me` | JWT | Update profile fields (alias for PATCH `/users/me/profile`). |
| GET | `/users/me/profile` | JWT | Onboarding profile fields only. |
| PATCH | `/users/me/profile` | JWT | Update onboarding profile fields. |
| DELETE | `/users/me` | JWT | Self-service deletion: immediate soft-delete + session revocation. Hard purge is scheduled after `ACCOUNT_DELETION_SLA_DAYS`. Returns `{ purgeScheduledFor: ISO8601 }`. |
| GET | `/users/me/export` | JWT | Full data export as JSON. Pass `x-journal-unlock-token` header to include journal entries; the journal section is present but empty without it. |

---

### Dashboard — `/api/v1/dashboard`

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| GET | `/dashboard` | JWT | Aggregated cards: water progress, today mood/sleep, upcoming cycle day, next calendar event. p95 target < 300ms. |

---

### Water — `/api/v1/water`

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| GET | `/water/goal` | JWT | Daily water goal (ml). |
| PATCH | `/water/goal` | JWT | Set or update daily water goal. |
| POST | `/water/logs` | JWT | Log a water intake entry. Body: `{ clientGeneratedId: UUID, amountMl: number }`. |
| DELETE | `/water/logs/:id` | JWT | Delete a mistaken water log. |
| GET | `/water/today` | JWT | Today's progress towards goal and companion animation state. |
| GET | `/water/history` | JWT | Chart-ready history. Query: `range=daily\|weekly\|monthly`. p95 target < 800ms. |

---

### Cycles — `/api/v1/cycles`

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| POST | `/cycles/periods` | JWT | Create a new period log. |
| PATCH | `/cycles/periods/:id` | JWT | Update an existing period log. |
| DELETE | `/cycles/periods/:id` | JWT | Soft-delete a period log. |
| POST | `/cycles/symptoms` | JWT | Log symptoms for a date. |
| GET | `/cycles/calendar` | JWT | Cycle calendar for one month. Query: `year`, `month`. |
| GET | `/cycles/stats` | JWT | Aggregate cycle history statistics (average length, variation, etc.). |

---

### Mood — `/api/v1/mood`

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| POST | `/mood/logs` | JWT | Log daily mood rating. |
| GET | `/mood/history` | JWT | Chart-ready mood history. Query: `range`. |

---

### Sleep — `/api/v1/sleep`

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| POST | `/sleep/logs` | JWT | Log sleep (duration, quality). |
| GET | `/sleep/history` | JWT | Chart-ready sleep history. Query: `range`. |

---

### Journal — `/api/v1/journal`

Journal entries are encrypted at rest. Every write/read endpoint requires a valid
unlock token obtained from `POST /journal/unlock` — pass it in the
`x-journal-unlock-token` header. The PIN is hashed (bcrypt) before storage.

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| POST | `/journal/lock` | JWT | Set or replace the Journal PIN. |
| POST | `/journal/unlock` | JWT | Verify the PIN. Returns `{ unlockToken }` (short-lived, stored in Redis). |
| POST | `/journal/entries` | JWT + unlock | Create a private journal entry. |
| GET | `/journal/entries` | JWT + unlock | List entries. Query: `limit`, `cursor`. |
| GET | `/journal/entries/:id` | JWT + unlock | Read a single entry. |
| PATCH | `/journal/entries/:id` | JWT + unlock | Update entry content. |
| DELETE | `/journal/entries/:id` | JWT + unlock | Soft-delete a journal entry. |
| GET | `/journal/search` | JWT + unlock | Full-text search entries. Query: `q`. |

---

### Insights — `/api/v1/insights`

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| GET | `/insights` | JWT | Non-diagnostic cross-module correlations (mood vs. cycle phase, sleep vs. activity, etc.). |

---

### Fitness — `/api/v1/fitness`

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| POST | `/fitness/exercise/logs` | JWT | Log a manual exercise session. |
| PUT | `/fitness/steps` | JWT | Create or update manual step count for a local day (upsert by date). |
| GET | `/fitness/trends` | JWT | Fitness trends over time. |

---

### Diet — `/api/v1/diet` and `/api/v1/weight`

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| PATCH | `/diet/goal` | JWT | Set daily calorie goal. |
| POST | `/diet/meals` | JWT | Log a meal. |
| GET | `/diet/today` | JWT | Today's calorie summary. |
| GET | `/diet/bmi` | JWT | Compute BMI from profile height and latest weight log. |
| POST | `/weight/logs` | JWT | Log weight. |
| GET | `/weight/history` | JWT | Weight history over time. |

---

### Beauty — `/api/v1/beauty`

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| POST | `/beauty/routines` | JWT | Create a beauty routine. |
| GET | `/beauty/routines` | JWT | List all routines. |
| POST | `/beauty/routines/:id/steps` | JWT | Add or update a step within a routine. |
| POST | `/beauty/routines/:id/completions` | JWT | Log completion of a routine. |
| POST | `/beauty/products/purchases` | JWT | Log a product purchase and schedule a repurchase reminder notification. |

---

### Calendar — `/api/v1/calendar`

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| POST | `/calendar/events` | JWT | Create a calendar event. |
| PATCH | `/calendar/events/:id` | JWT | Update a calendar event. |
| DELETE | `/calendar/events/:id` | JWT | Soft-delete a calendar event. |
| GET | `/calendar` | JWT | All events in a UTC date range. Query: `from`, `to` (ISO 8601). |
| GET | `/calendar/upcoming` | JWT | Next N events for the dashboard widget. Query: `limit`. |
| PUT | `/calendar/notes/:localDate` | JWT | Create or update a daily note (`localDate` = `YYYY-MM-DD`). |
| DELETE | `/calendar/notes/:localDate` | JWT | Delete a daily note. |

---

### Notifications — `/api/v1/notifications`

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| POST | `/notifications/devices` | JWT | Register (or refresh) an FCM device token for Android push. |
| POST | `/notifications/subscriptions` | JWT | Register (or refresh) a Web Push subscription for browser push. |
| GET | `/notifications/preferences` | JWT | List all notification categories with the user's effective preference. |
| PATCH | `/notifications/preferences` | JWT | Update one category's on/off, frequency, and quiet-hours settings. |
| POST | `/notifications/delivery-log/:id/opened` | JWT | Report that a delivered notification was opened (engagement analytics, internal only). |

---

### Sync — `/api/v1/sync`

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| POST | `/sync/batch` | JWT | Apply a batch of offline operations. Returns 207 Multi-Status with per-operation results. |
| GET | `/sync/changes` | JWT | Server-side changes since a sync cursor. Query: `since` (ISO 8601 or Unix ms). |

---

## Environment Variables

### Required in every environment

| Variable | Dev default | Notes |
|----------|-------------|-------|
| `DATABASE_URL` | `postgresql://womanapp:womanapp@localhost:5432/womanapp?schema=public` | Full Postgres connection string. Strip `?schema=public` for `pg_dump`/`pg_restore`. |
| `REDIS_URL` | `redis://localhost:6379` | Single-node Redis. Cluster not supported without code changes. |
| `JWT_ACCESS_SECRET` | *(change-me placeholder)* | Min 32 chars. Generate: `node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"` |
| `JWT_REFRESH_SECRET` | *(change-me placeholder)* | Must differ from `JWT_ACCESS_SECRET`. |

### Has a working default — only change if you need different behaviour

| Variable | Default | Notes |
|----------|---------|-------|
| `NODE_ENV` | `development` | Set to `production` in prod. Disables Swagger UI + enables strict helmet CSP. |
| `PORT` | `3000` | HTTP listen port. |
| `LOG_LEVEL` | `info` | `fatal\|error\|warn\|info\|debug\|trace\|silent`. |
| `LOG_PRETTY` | `true` | Set `false` in prod for JSON logs (required by most log aggregators). |
| `JWT_ACCESS_TTL` | `15m` | Access token lifetime. Shorter = more secure, more refresh calls. |
| `JWT_REFRESH_TTL` | `30d` | Refresh token lifetime. Rotating single-use. |
| `CORS_ORIGINS` | `http://localhost:3000,http://localhost:5173` | Comma-separated origin allowlist. |
| `TRUST_PROXY_HOPS` | `0` | Set to `1` behind a single load balancer / reverse proxy. Higher values trust more `X-Forwarded-For` hops. Misconfiguring this lets clients spoof IPs to bypass per-IP rate limiting. |
| `RATE_LIMIT_TTL` | `60` | Global rate-limit window (seconds). |
| `RATE_LIMIT_LIMIT` | `120` | Requests per window for all non-auth routes. |
| `AUTH_RATE_LIMIT_TTL` | `60` | Auth route rate-limit window. |
| `AUTH_RATE_LIMIT_LIMIT` | `10` | Requests per window for auth routes (`@AuthThrottle()` routes only). |
| `LOGIN_MAX_ATTEMPTS` | `5` | Failed logins before per-account/IP lockout. |
| `LOGIN_ATTEMPT_WINDOW_SECONDS` | `900` | Rolling window for login attempt counting. |
| `LOGIN_LOCKOUT_BASE_SECONDS` | `30` | Base lockout duration (doubles per violation beyond threshold). |
| `LOGIN_LOCKOUT_MAX_SECONDS` | `3600` | Lockout duration cap. |
| `PASSWORD_RESET_TTL_MINUTES` | `30` | Password reset link validity. |
| `PASSWORD_RESET_URL_BASE` | `http://localhost:5173/reset-password` | Frontend reset page. The single-use token is appended as `?token=`. |
| `ACCOUNT_DELETION_SLA_DAYS` | `30` | Days between deletion request and hard data purge. |
| `JOURNAL_PHOTO_STORAGE_DIR` | `./data/journal-photos` | Local disk path for journal photo attachments. |

### Required only in production (leave blank in dev for graceful degradation)

| Variable | Description |
|----------|-------------|
| `FCM_PROJECT_ID` | Firebase project ID for Android push. Blank → console/no-op adapter. |
| `FCM_CLIENT_EMAIL` | Firebase service account email. |
| `FCM_PRIVATE_KEY` | Firebase service account private key (`-----BEGIN PRIVATE KEY-----\n...`). |
| `VAPID_PUBLIC_KEY` | Web Push VAPID public key. Generate: `npx web-push generate-vapid-keys`. |
| `VAPID_PRIVATE_KEY` | Web Push VAPID private key. |
| `VAPID_SUBJECT` | `mailto:` address for the VAPID subject. |
| `GOOGLE_CLIENT_ID` | OAuth client ID for Google Sign-In. Blank → `POST /auth/google` returns 503. |

### Differences by environment

| | Local dev | Staging | Production |
|-|-----------|---------|------------|
| `NODE_ENV` | `development` | `production` | `production` |
| `LOG_PRETTY` | `true` | `false` | `false` |
| `TRUST_PROXY_HOPS` | `0` | `1` | `1` (or more if behind Cloudflare) |
| JWT secrets | any string ≥ 32 chars | strong random | strong random, stored in secrets manager |
| Firebase / VAPID | blank | optional (for push testing) | required |
| `GOOGLE_CLIENT_ID` | blank | optional | required if Google sign-in is used |
| `CORS_ORIGINS` | `localhost:*` | staging domain | production domain(s) only |
| `DATABASE_URL` | local docker-compose | managed DB host | managed DB host, connection pooling |
| `REDIS_URL` | local docker-compose | managed Redis host | managed Redis host |
| Rate limits | defaults fine | defaults fine | consider raising if traffic is high |

---

## Machine-readable spec

`openapi.json` at the repo root is the committed OpenAPI 3.0 spec, generated by
`scripts/export-openapi.js`. Re-generate after adding or changing endpoints:

```bash
npm run build
node scripts/export-openapi.js
```

The live Swagger UI at `/api/docs` always reflects the running build, but `openapi.json`
is what CI and any downstream code-generation tools should import.
