# User Testing Guide

A complete, click-by-click walkthrough for setting up this backend and manually
testing **every single feature** through the built-in Swagger UI — no coding,
no Postman collection, no frontend required. If you've never touched this
project before, start at Step 1 and follow along in order.

---

## Part 1 — Setup

### What you need installed first

- **Node.js 20 or newer** — check with `node -v`
- **Docker Desktop** (for Postgres + Redis) — check with `docker -v`
- A terminal (PowerShell, Git Bash, whatever you're comfortable with)

### Step 1 — Get the database and cache running

From the project root:

```bash
docker compose up -d postgres redis
```

This starts two containers in the background: Postgres (the database) and
Redis (used for rate limiting, login lockouts, journal unlock tokens, and
background jobs). Leave them running for the rest of this guide.

Verify both came up:

```bash
docker compose ps
```

You should see `postgres` and `redis` listed as `running`/`healthy`.

### Step 2 — Configure environment variables

```bash
cp .env.example .env
```

The defaults in `.env.example` already work for local testing out of the box
— you don't need to fill in Firebase/VAPID/Google keys to test the app.
Those are only required for real push notifications and Google Sign-In; every
other feature works without them.

### Step 3 — Install dependencies

```bash
npm install
```

This also runs `prisma generate` automatically (wires up the database client).

### Step 4 — Create the database tables

```bash
npm run prisma:migrate
```

This applies every migration in `prisma/migrations/` to your fresh Postgres
container. You'll see a list of migration names scroll by — that's expected.

### Step 5 — Seed reference data (optional but recommended)

```bash
npm run prisma:seed
```

This loads ~30 daily wellness tips and the base user role. Not required for
testing the API, but some dashboard/insights responses look nicer with it.

### Step 6 — Start the app

```bash
npm run start:dev
```

Wait for a line like:

```
API listening on http://localhost:3000 (prefix /api/v1, docs /api/docs)
```

Leave this terminal running. Open a **second terminal** if you need to run
other commands.

### Step 7 — Open the interactive API docs

Go to **http://localhost:3000/api/docs** in your browser.

This is a **Swagger UI** — every endpoint in the API is listed, grouped by
feature area, with a "Try it out" button that lets you send a real request
and see the real response, right in the browser. This is what you'll use for
the rest of this guide.

### Quick sanity check

Before testing features, confirm the app is healthy:

- `GET /health` → should return `{"status":"ok"}` (in your browser, just visit
  http://localhost:3000/health directly)
- `GET /ready` → should return 200; this confirms Postgres and Redis are both
  reachable, not just that the process is alive

If either fails, Docker containers likely aren't up — go back to Step 1.

---

## Part 2 — How authentication works in Swagger UI

Nearly every endpoint requires you to be "logged in" — the app needs to know
whose water log, mood entry, etc. you're creating. Here's the one-time setup
per testing session:

### Step A — Create an account

1. In Swagger UI, find the **auth** section and expand `POST /auth/signup`.
2. Click **"Try it out"**.
3. Replace the example request body with:
   ```json
   {
     "email": "tester@example.com",
     "password": "Str0ng!Passw0rd",
     "timezone": "Asia/Kolkata",
     "displayName": "Test User"
   }
   ```
4. Click **Execute**.
5. You should get back a `201` response containing an `accessToken` and a
   `refreshToken`. **Copy the `accessToken` value** (the long string, not
   including quotes).

> Password rule: minimum 8 characters, at least one lowercase, one uppercase,
> one number.

### Step B — Authorize Swagger UI to send that token automatically

1. Scroll to the top of the Swagger UI page and click the green
   **"Authorize"** button (top-right, with a padlock icon).
2. Paste your `accessToken` into the `access-token` field (just the token —
   no need to type "Bearer", Swagger adds that for you).
3. Click **Authorize**, then **Close**.

Now every "Try it out" call on every endpoint automatically includes your
token. You only need to do this once per session — it persists across page
reloads too, thanks to `persistAuthorization`.

**Access tokens expire after 15 minutes.** If you start getting `401
Unauthorized` partway through testing, get a new pair via `POST
/auth/refresh` (send your `refreshToken` in the body) and re-authorize with
the new `accessToken`.

You're now ready to test every feature below. Each section tells you what to
try and what a good result looks like.

---

## Part 3 — Feature-by-feature walkthrough

For each feature area: what it's for, which endpoints to try, and example
payloads you can paste straight into Swagger UI's "Try it out" boxes.

### 3.1 Auth (`/auth/*`)

The account lifecycle: signup, login, session refresh, logout, password reset.

| Try this | What you're testing |
|---|---|
| `POST /auth/login` with your test email/password | Confirms login works independently of signup |
| `POST /auth/refresh` with your `refreshToken` | Rotates to a new token pair — the **old** refresh token stops working after this (single-use, security feature) |
| `POST /auth/logout` with your current `refreshToken` | Revokes that one device's session |
| `POST /auth/logout-all` (no body needed, just your bearer token) | Revokes every session for the account |
| `POST /auth/forgot-password` with `{ "email": "tester@example.com" }` | Always returns 204 whether or not the email exists — check your server terminal logs for a "sent reset email" line (dev uses a console mailer, no real email is sent) |
| `POST /auth/google` | Returns 503 unless `GOOGLE_CLIENT_ID` is set in `.env` — expected in local testing |

**Try triggering rate limiting:** call `POST /auth/refresh` with a garbage
token (`{ "refreshToken": "not-real" }`) repeatedly, ~10+ times in a row. You
should see `401 Unauthorized` for a while, then `429 Too Many Requests` once
you exceed the auth bucket (10 requests / 60 seconds by default). This is
intentional brute-force protection.

**Try account lockout:** call `POST /auth/login` with the right email but a
**wrong password** 5 times in a row (`LOGIN_MAX_ATTEMPTS`). The 6th attempt
returns `423 Locked` even with the *correct* password, for a short cooldown
— this is a separate, per-account protection from the rate limiter above.

### 3.2 Users & Profile (`/users/*`)

| Try this | What you're testing |
|---|---|
| `GET /users/me` | Your account + profile combined |
| `PATCH /users/me/profile` with `{ "displayName": "Jane", "avgCycleLength": 28, "avgPeriodLength": 5, "heightCm": 165, "weightKg": 60, "unitSystem": "metric" }` | Onboarding fields used elsewhere (BMI, cycle predictions) |
| `GET /users/me/export` | Full data export as JSON — should include every module's data for your account. Try it again with header `x-journal-unlock-token` (see §3.7) set to see journal entries included too |
| `DELETE /users/me` | **Careful** — this soft-deletes your account and schedules a hard purge. Only try this at the very end of your testing session, on a throwaway account |

### 3.3 Water (`/water/*`)

| Try this | What you're testing |
|---|---|
| `PATCH /water/goal` with `{ "goalMl": 2200 }` | Set your daily goal |
| `GET /water/goal` | Confirm it saved |
| `POST /water/logs` with `{ "presetAmountMl": 250, "clientGeneratedId": "<any UUID>" }` | Log a quick preset amount. Generate a UUID at https://www.uuidgenerator.net/ or just use a different random string each time |
| `POST /water/logs` with `{ "amountMl": 750, "clientGeneratedId": "<new UUID>" }` | Log a custom amount instead of a preset |
| `GET /water/today` | See today's total vs. goal |
| `GET /water/history?range=weekly` | Chart-ready history — log a few more entries first to see it populate |
| `DELETE /water/logs/:id` (use an `id` from a previous log's response) | Remove a mistaken entry |

### 3.4 Cycles (`/cycles/*`)

| Try this | What you're testing |
|---|---|
| `POST /cycles/periods` with `{ "startDate": "2026-07-01", "flowIntensity": "medium", "clientGeneratedId": "<UUID>" }` | Log a period. `flowIntensity` is one of `light`, `medium`, `heavy`, `spotting` |
| `PATCH /cycles/periods/:id` with `{ "endDate": "2026-07-05" }` | Close out the period |
| `POST /cycles/symptoms` with `{ "occurredAt": "2026-07-05T00:00:00.000Z", "tags": ["cramps", "fatigue"], "clientGeneratedId": "<UUID>" }` | Log symptoms for a day |
| `GET /cycles/calendar?year=2026&month=7` | Calendar view for the month, including predicted future periods once you've logged 1-2 real ones |
| `GET /cycles/stats` | Average cycle/period length once you have enough logged history |

### 3.5 Mood & Sleep (`/mood/*`, `/sleep/*`)

| Try this | What you're testing |
|---|---|
| `POST /mood/logs` with `{ "clientGeneratedId": "<UUID>", "occurredAt": "2026-07-06T09:00:00.000Z", "score": 4, "emoji": "🙂", "tags": ["calm"] }` | Mood score is 1–5 |
| `GET /mood/history?range=weekly` | Chart-ready mood trend |
| `POST /sleep/logs` with `{ "clientGeneratedId": "<UUID>", "bedtime": "2026-07-05T22:30:00.000Z", "wakeTime": "2026-07-06T06:45:00.000Z", "quality": 4 }` | `quality` is 1–5. Duration is computed automatically from bedtime/wakeTime |
| `GET /sleep/history?range=weekly` | Chart-ready sleep trend |

### 3.6 Dashboard & Insights

| Try this | What you're testing |
|---|---|
| `GET /dashboard` | The one-call summary screen: water progress, today's mood/sleep, cycle day, next calendar event — log a few entries in other modules first, then call this to see them all rolled up |
| `GET /insights` | Cross-module correlations (e.g. mood vs. cycle phase) — needs several weeks of mood + period data to produce anything meaningful; with a fresh account this may come back mostly empty, which is correct behavior, not a bug |

### 3.7 Journal (`/journal/*`) — the one feature with an extra lock step

Journal entries are encrypted at rest and PIN-gated, so there's a two-step
unlock flow before you can read or write anything.

1. `POST /journal/lock` with `{ "pin": "1234" }` — sets your PIN (4-12
   digits). Returns 204, no body.
2. `POST /journal/unlock` with `{ "pin": "1234" }` — verifies the PIN and
   returns `{ "unlockToken": "...", "expiresAt": "..." }`. **Copy the
   `unlockToken`.**
3. For every journal read/write endpoint below, you must set a header named
   `x-journal-unlock-token` to that value. In Swagger UI, each journal
   endpoint that needs it has a header input field right in its "Try it out"
   form — paste the token there each time (Swagger UI does not persist this
   one automatically the way it does the bearer token).

| Try this (all need the unlock header) | What you're testing |
|---|---|
| `POST /journal/entries` with `{ "clientGeneratedId": "<UUID>", "entryType": "freeform", "occurredAt": "2026-07-06T20:30:00.000Z", "content": "Today was good." }` | Free-form entry |
| `POST /journal/entries` with `{ "clientGeneratedId": "<UUID>", "entryType": "gratitude", "occurredAt": "2026-07-06T20:30:00.000Z", "gratitudeItems": ["coffee", "sunshine", "a good book"] }` | Gratitude entries require **exactly 3** items |
| `GET /journal/entries` | List your entries — try it **without** the unlock header first and confirm you get rejected, then add the header back |
| `GET /journal/search?q=good` | Full-text search across your entries |
| `PATCH /journal/entries/:id` with `{ "content": "Updated thought." }` | Edit an entry |
| `DELETE /journal/entries/:id` | Soft-delete an entry |

**Worth verifying:** the unlock token expires after a short time (check
`expiresAt` in the unlock response). Wait past that time and confirm a
journal call fails until you unlock again — this proves the PIN-gate isn't
just cosmetic.

### 3.8 Diet & Weight (`/diet/*`, `/weight/*`)

| Try this | What you're testing |
|---|---|
| `PATCH /diet/goal` with `{ "dailyCalorieGoal": 2000 }` | |
| `POST /diet/meals` with `{ "clientGeneratedId": "<UUID>", "occurredAt": "2026-07-06T13:00:00.000Z", "mealName": "Chicken salad", "calories": 450, "mealType": "lunch" }` | `mealType` is one of `breakfast`, `lunch`, `dinner`, `snack` |
| `GET /diet/today` | Today's calorie total vs. goal |
| `POST /weight/logs` with `{ "clientGeneratedId": "<UUID>", "occurredAt": "2026-07-06T08:00:00.000Z", "weightKg": 60.5 }` | |
| `GET /weight/history` | |
| `GET /diet/bmi` | Requires `heightCm` set on your profile (§3.2) and at least one weight log — otherwise expect an error explaining what's missing |

### 3.9 Fitness (`/fitness/*`)

| Try this | What you're testing |
|---|---|
| `POST /fitness/exercise/logs` with `{ "clientGeneratedId": "<UUID>", "occurredAt": "2026-07-06T18:00:00.000Z", "type": "running", "durationMinutes": 30, "intensity": "medium" }` | `intensity` is `low`, `medium`, or `high` |
| `PUT /fitness/steps` with `{ "clientGeneratedId": "<UUID>", "localDate": "2026-07-06", "steps": 8000 }` | Calling this twice for the same `localDate` **updates** the count rather than creating a duplicate — try it twice with different `steps` values to confirm |
| `GET /fitness/trends` | Aggregated view across logged exercise + steps |

### 3.10 Beauty (`/beauty/*`)

| Try this | What you're testing |
|---|---|
| `POST /beauty/routines` with `{ "clientGeneratedId": "<UUID>", "name": "Evening skincare", "category": "skincare", "reminderLocalTime": "20:30" }` | `category` is `skincare` or `haircare`. **Copy the returned routine `id`** |
| `POST /beauty/routines/:id/steps` with `{ "clientGeneratedId": "<UUID>", "stepOrder": 1, "title": "Cleanse", "instructions": "Gentle cleanser, lukewarm water" }` | Add a step to that routine |
| `GET /beauty/routines` | Confirm the routine and step both show up |
| `POST /beauty/routines/:id/completions` with `{ "clientGeneratedId": "<UUID>", "occurredAt": "2026-07-06T20:35:00.000Z" }` | Log that you completed the routine today |
| `POST /beauty/products/purchases` with `{ "clientGeneratedId": "<UUID>", "productName": "Face wash", "occurredAt": "2026-07-06T09:00:00.000Z", "estimatedDurationDays": 60 }` | Schedules a repurchase reminder ~60 days out (check the `notifications` BullMQ queue depth via `/metrics` to see the job land — see §3.13) |

### 3.11 Calendar (`/calendar/*`)

| Try this | What you're testing |
|---|---|
| `POST /calendar/events` with `{ "clientGeneratedId": "<UUID>", "title": "Doctor appointment", "startAt": "2026-07-10T09:00:00.000Z", "endAt": "2026-07-10T10:00:00.000Z", "reminderOffsetsMinutes": [10, 60] }` | Reminders fire 10 and 60 minutes before, via the notification system |
| `GET /calendar?from=2026-07-01T00:00:00.000Z&to=2026-07-31T23:59:59.000Z` | All events (and predicted period days) in a date range |
| `GET /calendar/upcoming?limit=5` | What the dashboard's "next event" widget would show |
| `PATCH /calendar/events/:id` with `{ "title": "Doctor appointment (rescheduled)" }` | Partial update |
| `PUT /calendar/notes/2026-07-06` with `{ "note": "Felt great today" }` | Daily notes are keyed by date, not by an id — calling this again for the same date **replaces** the note |
| `DELETE /calendar/notes/2026-07-06` | |
| `DELETE /calendar/events/:id` | Soft-delete |

### 3.12 Notifications (`/notifications/*`)

Push notifications need real FCM/VAPID credentials to actually deliver (see
`.env.example`) — without them, the app falls back to a console/no-op
adapter, so these endpoints still work for testing the *data model*, they
just won't produce a real push on a device.

| Try this | What you're testing |
|---|---|
| `GET /notifications/preferences` | Every notification category with your current on/off + quiet-hours settings (defaults merged in even if you've never touched them) |
| `PATCH /notifications/preferences` with `{ "category": "water_reminder", "enabled": true, "frequencyMinutes": 120, "quietHoursStart": "22:00", "quietHoursEnd": "07:00", "quietHoursPolicy": "defer" }` | `quietHoursPolicy` is `suppress` (drop it) or `defer` (send right after quiet hours end) |
| `POST /notifications/devices` with `{ "fcmToken": "test-token-123" }` | Register a (fake, for testing) Android push token |
| `POST /notifications/subscriptions` with `{ "endpoint": "https://fcm.googleapis.com/fake", "keys": { "p256dh": "fake", "auth": "fake" } }` | Register a (fake) browser push subscription |
| `POST /notifications/delivery-log/:id/opened` | You'll need a real delivery log `id` — these are created server-side when a notification job actually fires, so this is easiest to test after triggering a repurchase reminder (§3.10) or calendar reminder (§3.11) and checking Postgres directly (`notification_delivery_log` table) for an `id` to use |

### 3.13 Sync (`/sync/*`) — offline-first clients

Simulates what a mobile app does after being offline: batch-apply queued
local changes, then ask "what changed on the server since I was last here."

| Try this | What you're testing |
|---|---|
| `POST /sync/batch` with a body like: `{ "operations": [{ "module": "water", "op": "create", "clientGeneratedId": "<UUID>", "occurredAt": "2026-07-06T09:00:00.000Z", "payload": { "amountMl": 500 } }] }` | Returns 207 Multi-Status with a per-operation result — check that the water log actually appears in `GET /water/history` afterward |
| `GET /sync/changes?since=2026-07-01T00:00:00.000Z` | Everything that changed since that timestamp, across modules — useful to verify after making several changes above |

### 3.14 Infrastructure endpoints (not in Swagger UI — visit directly in browser)

| URL | What it shows |
|---|---|
| http://localhost:3000/health | Liveness — always 200 if the process is up |
| http://localhost:3000/ready | Readiness — 200 only if Postgres + Redis are both reachable |
| http://localhost:3000/metrics | Raw Prometheus metrics: request counts/latency per route, BullMQ queue depths (`waiting`/`active`/`failed` job counts per queue). Not pretty to read by eye, but confirms the app is tracking real traffic — look for lines like `http_requests_total{route="/api/v1/water/logs",...}` after you've made a few calls above |

---

## Part 4 — Bigger end-to-end scenarios worth trying

Once you've poked at each feature individually, try these multi-step flows —
they exercise several modules together and are closer to how a real user
would actually use the app:

1. **A full day of logging**: log water 3-4 times, log a mood, log sleep from
   last night, log a meal, then call `GET /dashboard` and confirm every card
   reflects what you just entered.
2. **A full cycle**: log a period start, log symptoms across a few days, end
   the period, then check `GET /cycles/calendar` for next month — you should
   see a **predicted** period window appear automatically once you have at
   least one completed cycle logged.
3. **Journal privacy**: set a PIN, add an entry, then try reading
   `/journal/entries` in a fresh browser tab's Swagger UI **without**
   authorizing/unlocking — confirm you're properly blocked at both the JWT
   layer and the PIN layer independently.
4. **Account offboarding**: on a throwaway test account, call
   `GET /users/me/export` to get your full data as JSON, save it, then call
   `DELETE /users/me` and confirm `GET /users/me` afterward returns 401 (the
   account's sessions were revoked as part of deletion).
5. **Rate limiting under load**: fire `POST /water/logs` 20+ times back to
   back — all should succeed (the strict 10/60s bucket only applies to auth
   routes, not this one). Then fire `POST /auth/refresh` with a bad token
   10+ times — this **should** start returning 429. This distinction is the
   core rate-limiting behavior documented in `docs/security.md`.

---

## Part 5 — If something goes wrong

| Symptom | Likely cause | Fix |
|---|---|---|
| Every request returns "Invalid environment configuration" on startup | `.env` missing or incomplete | Re-check Step 2 — make sure you copied `.env.example` to `.env` |
| `ECONNREFUSED` on startup | Postgres/Redis containers aren't running | `docker compose ps` — if not `running`, re-run `docker compose up -d postgres redis` |
| Every authenticated call returns `401 Unauthorized` | Access token expired (15 min) or you skipped the Authorize step | Get a new token via `/auth/refresh` or `/auth/login`, click Authorize again in Swagger UI |
| Journal calls return an unlock-related error even though you called `/journal/unlock` | Unlock token expired, or you forgot to paste it into the `x-journal-unlock-token` header on *this specific* request (it isn't remembered automatically like the bearer token is) | Call `/journal/unlock` again, copy the fresh token, paste it into the header field on the request you're making |
| `429 Too Many Requests` on a non-auth route | You're testing so fast you're hitting the global limit (120 req/60s) — this is rare in manual testing | Wait 60 seconds and continue |
| `423 Locked` on login | You entered the wrong password 5+ times in a row on that account | Wait out the lockout window (starts at 30s, doubles per repeat offense), or sign up a new test account |
| Full reset needed | You've made a mess of test data and want a clean slate | `docker compose down -v && docker compose up -d postgres redis`, then repeat Steps 4-6 (⚠️ this deletes all data in the containers) |

---

## Reference

- Full endpoint list with request/response shapes: [`docs/api-overview.md`](docs/api-overview.md)
- Machine-readable OpenAPI spec: [`openapi.json`](openapi.json)
- Security model (rate limiting, encryption, lockouts): [`docs/security.md`](docs/security.md)
- Automated test suite (if you'd rather run tests than click through Swagger): [`docs/testing.md`](docs/testing.md)
