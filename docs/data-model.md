# Data Model

This document explains the unified schema in [`prisma/schema.prisma`](../prisma/schema.prisma):
the core account tables, the shared time-series log pattern every product
module builds on, and the offline-sync idempotency contract. It is the single
source of truth for *why* the schema looks the way it does — read it before
adding a new table.

---

## 1. Core tables

```
users ──1:1── user_profiles
  │
  ├──1:N── refresh_tokens          (rotation chain + family revocation)
  └──N:M── roles   (via user_roles)
```

- **`users`** — the one account every module writes against. `email` is
  `citext` (case-insensitive unique) so `Jane@x.com` and `jane@x.com` collide
  as the same account. `password_hash` is nullable for Google-only accounts.
  `status` (`active | pending_deletion | deleted | suspended`) carries the
  self-service deletion lifecycle (Phase 3): deletion soft-deletes immediately
  (`deleted_at` set, `status = pending_deletion`) and a background job later
  hard-purges/anonymizes within the configured SLA.
- **`user_profiles`** — 1:1 with `users` (PK = FK, no separate id). Holds
  everything prediction/formatting logic needs: `avg_cycle_length` /
  `avg_period_length` (rolling-average inputs for the Phase 5 prediction
  engine), `timezone` (IANA string — the single source of truth for every
  "user-local day" calculation across water streaks, step logs, notification
  quiet hours, etc.), and `unit_system` for display-only conversions (all
  measurements are stored in metric canonically; conversion is a server-side
  utility, never a schema concern).
- **`refresh_tokens`** — supports rotation and theft detection (Phase 3).
  Every token minted from one login shares a `family_id`; if a *already-used*
  (rotated) token is presented again, the whole family is revoked in one
  `UPDATE ... WHERE family_id = ?`, without needing to walk the
  `rotated_from_id` lineage. The lineage pointer is kept anyway for audit/debug
  purposes (self-relation `TokenRotation`).
- **`roles` / `user_roles`** — minimal RBAC scaffolding. Only a `user` role is
  seeded for MVP, but the mechanism (join table + `@Roles()` guard in Phase 3)
  exists from day one per the non-negotiable RBAC principle.

---

## 2. The unified time-series log pattern

Every log table — `period_logs`, `symptom_logs`, `water_logs`, `mood_logs`,
`sleep_logs`, `meal_logs`, `weight_logs`, `exercise_logs`, `step_logs`,
`journal_entries`, `beauty_routines` / `routine_steps` / `routine_completions`
/ `product_purchases`, `calendar_events` — shares the same seven columns:

| Column               | Purpose                                                             |
| -------------------- | --------------------------------------------------------------------|
| `id`                 | Server-generated UUID primary key (`gen_random_uuid()`, DB-side).    |
| `client_generated_id`| Client-supplied UUID. See §3 — powers idempotent offline sync.      |
| `user_id`            | **Denormalized onto every table**, even where derivable via a parent FK (e.g. `routine_steps.user_id` duplicates `routine.user_id`). This is deliberate: it's what makes the "common time-series data layer" usable for cross-module correlation (Phase 9 Insights) without an N-join fan-out for every query. |
| `occurred_at`        | UTC timestamp the event actually happened (not `created_at`). Paired with `user_id` in a composite index on every table — this is what powers history/chart/aggregation endpoints within the &lt;800ms target. |
| `created_at` / `updated_at` | Standard audit columns. `updated_at` also doubles as the conflict-resolution field for sync (§3). |
| `source`             | `manual \| sync \| wearable` (see §4 for why `wearable` exists already). |
| `deleted_at`         | Soft delete. Nothing is ever hard-deleted by product code; hard purges are a distinct, explicit Phase 3/10 job (account deletion SLA). |

A few tables adapt the pattern to their domain rather than following it
literally:

- **`calendar_events`** uses `start_at` (indexed with `user_id`) instead of a
  generic `occurred_at`, since the natural query shape is a date **range**
  (`GET /calendar?from=&to=`), not a single-instant history chart.
- **`sleep_logs`** stores `occurred_at` as an alias for `bedtime` so it indexes
  identically to every other log table, alongside the real `bedtime` /
  `wake_time` pair. `duration_minutes` is computed and stored by the
  application at write time (Phase 8) — not a DB generated column — so the
  write path stays portable.
- **Predicted period/ovulation/fertile-window entries are never persisted.**
  They're computed live by the Phase 5 prediction engine and merged into
  calendar/dashboard responses as read-only virtual entries. There is no
  table for them.

---

## 3. Offline-sync idempotency pattern

Every log table has:

```prisma
@@unique([userId, clientGeneratedId])
```

The client generates a UUID **per log entry** (not per request) before it
ever reaches the server — typically at the moment the user takes the action
offline. When the client syncs (`POST /sync/batch`, Phase 7):

1. The server looks up `(user_id, client_generated_id)`.
2. If no row exists, insert it — a brand-new log entry.
3. If a row already exists, the write is a **no-op that returns the existing
   record** (not an error) — replaying the same batch twice, or retrying after
   a flaky connection, never creates duplicates.
4. For **updates** to an existing record (e.g. editing a period's flow
   intensity), conflict resolution is **last-write-wins on `updated_at`**: the
   incoming write only applies if its client-side timestamp is newer than the
   row's current `updated_at`.

Scoping the unique constraint to `(user_id, client_generated_id)` — rather
than a bare global-unique `client_generated_id` — matters for two reasons:
it's what "unique **per user**" in the spec literally means, and it means a
malformed or malicious sync payload can never collide with another user's
data by guessing/reusing a UUID.

`GET /sync/changes?since=cursor` (Phase 7) is the complementary pull side:
clients page through everything with `updated_at > cursor` to catch
server-side changes from other devices — the same `updated_at` column powers
both the push conflict policy and the pull cursor.

---

## 4. Forward-compatible design choices

A few fields are shaped for phases that haven't landed yet, so those phases
require **no migration**:

- **`LogSource` enum has three values (`manual | sync | wearable`)**, not two.
  `wearable` is unused until Phase 9's step-count import, but adding it now —
  while the enum type is first created — avoids an `ALTER TYPE ... ADD VALUE`
  migration later (which Postgres restricts inside transactions).
- **`symptom_logs.tags` and `mood_logs.tags` are `text[]`, not Postgres
  enums.** The tag vocabulary lives in an application-layer constants file
  (Phase 5/8) specifically so the list can grow without a schema migration.
  Contrast this with `flow_intensity`, `meal_type`, `exercise_intensity`, and
  `routine_category` — genuinely closed, stable vocabularies — which **are**
  Postgres enums.
- **`notification_preferences.category` and `scheduled_notifications.category`
  are plain strings**, not an enum, because the Notifications Engine (Phase 4)
  is explicitly a registry where modules register their own categories
  dynamically. An enum would require a migration every time a module adds a
  notification type.
- **`user_streaks.module` and `gamification_stage` are plain strings.** The
  gamification service (Phase 6) is generic and reused by other modules
  (beauty routines, etc.); different modules may want different stage
  vocabularies than the illustrative `seed → sprout → bud → bloom`.

---

## 5. CHECK constraints

Prisma's schema language has no native `@check` attribute, so numeric-range
constraints are appended by hand to the generated migration SQL (see
`prisma/migrations/<timestamp>_init/migration.sql`). Categorical constraints
(flow intensity, meal type, exercise intensity, routine category, unit
system, user status, log source) are enforced by native Postgres **enum
types** instead — generated automatically from the `enum` blocks in the
Prisma schema, which is at least as strict as a `CHECK IN (...)` constraint.

Numeric CHECK constraints added:

| Table              | Constraint                                    | Why |
| ------------------ | ---------------------------------------------- | --- |
| `user_profiles`     | `avg_cycle_length BETWEEN 10 AND 90`           | Guards against nonsensical prediction-engine inputs. |
| `user_profiles`     | `avg_period_length BETWEEN 1 AND 15`           | Same. |
| `mood_logs`         | `score BETWEEN 1 AND 5`                        | Matches the fixed 1–5 UI scale. |
| `sleep_logs`        | `quality BETWEEN 1 AND 5`                      | Same. |
| `sleep_logs`        | `wake_time > bedtime`                          | Both are absolute UTC instants, so this holds even across midnight/DST. |
| `water_logs`        | `amount_ml > 0`                                | A zero/negative log is meaningless. |
| `weight_logs`       | `weight_kg > 0`                                | Same. |
| `meal_logs`         | `calories >= 0`                                | Same. |
| `exercise_logs`     | `duration_minutes > 0`                         | Same. |
| `product_purchases` | `estimated_duration_days > 0`                  | Same. |
| `period_logs`       | `end_date IS NULL OR end_date >= occurred_at`  | An end date can't precede its own start. |
| `calendar_events`   | `end_at IS NULL OR end_at > start_at`          | Same idea for events. |

---

## 6. Seed data

`prisma/seed.ts` is idempotent (safe to rerun):

- **Roles** — upserts the single `user` role by its unique `name`.
- **Daily tips** — upserts ~30 tips by a stable `slug` (e.g. `hydration-01`),
  spanning every module (water, cycles, mood, sleep, journal, diet, fitness,
  beauty, general). The `slug` is what makes reseeding safe — content can be
  edited and re-run without creating duplicates.

Run it with `npm run prisma:seed` (also invoked automatically by
`prisma migrate reset`).
