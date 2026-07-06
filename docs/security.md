# Security & Privacy Verification

This document records the Phase 10 production-readiness security pass:
what was verified, what was found and fixed, and what's deliberately out of
scope with the reasoning why. Read this alongside
[docs/data-model.md](data-model.md) (schema/PII rationale) and
[docs/offline-sync.md](offline-sync.md) (idempotency contract).

---

## 1. Endpoint audit (authenticated-by-default, RBAC, DTO validation, ownership)

Audited every controller across all 16 modules. Findings and fixes:

- **Journal write operations bypassed the PIN-lock requirement.**
  `POST /journal/entries`, `PATCH /journal/entries/:id`, and
  `DELETE /journal/entries/:id` only checked the normal JWT — the
  `x-journal-unlock-token` check that reads correctly enforced was missing
  entirely on writes. A stolen/leaked access token alone was enough to
  create, modify, or destroy private journal content without the PIN. Fixed
  in `src/modules/journal/journal.controller.ts` — every entry-touching
  route now calls `JournalLockService.assertUnlocked()` first. Covered by
  `test/phase8.e2e-spec.ts`.
- **Notification delivery-log ownership check used two queries.**
  `POST /notifications/delivery-log/:id/opened` fetched the row by `id`
  alone, then separately compared `entry.userId !== user.id` and threw
  `403` — meaning a client could distinguish "exists but isn't yours" (403)
  from "doesn't exist" (404), letting them enumerate valid ids belonging to
  other accounts. Fixed to a single `findFirst({ where: { id, userId } })`
  that returns `404` either way. Covered by `test/notifications.e2e-spec.ts`.
- Every other module (cycles, water, calendar, journal reads, mood/sleep,
  diet, fitness, beauty, insights, sync, users) was verified to scope every
  resource lookup/mutation by the caller's own `userId`, and every
  `@Body()`/`@Query()`/`@Param()` uses a typed, `class-validator`-decorated
  DTO. No other issues found.

## 2. Encryption at rest

**Decision: disk/volume-level encryption at rest, not application-layer
column encryption, for `journal_entries` and `symptom_logs`.** The Phase 10
brief explicitly offers this as an alternative to pgcrypto
column-level encryption, and it's the right call here for a concrete
reason, not just convenience:

`journal.service.ts`'s full-text search (`GET /journal/search`, built in
Phase 8) runs `to_tsvector('simple', content || mood_tag) @@
plainto_tsquery(...)` directly against the live `content` column at query
time. Column-level encryption (`pgp_sym_encrypt`) would store ciphertext in
that column — `to_tsvector` would then index/match encrypted bytes, which
bear no relationship to the plaintext, silently and completely breaking
search (a query for "evening walk" could never match, ever, regardless of
what's actually in the entry). The same problem would recur for any other
column-encrypted free-text field a future search feature touches.
`symptom_logs.tags` (a `text[]`) isn't searched by content anywhere in the
current codebase, so it *could* be encrypted without that specific conflict
— but doing so would require bypassing Prisma's type-safe query API for that
one field (arrays aren't a pgcrypto-native type; each write/read would need
hand-rolled raw SQL), for a field whose actual vocabulary (symptom tag names
like "cramps", "headache") isn't secret — only *that a specific user logged
a specific tag on a specific day* is, and that's exactly what row-level
access control (every query scoped by `userId` — see §1) plus
encryption-at-rest already protects. Encrypting it anyway would be
security-theater complexity without closing a real gap, so it isn't done
here either, for consistency.

**Deployment requirement:** the managed Postgres instance backing this API
**must** have disk/volume-level encryption at rest enabled — e.g. AWS RDS
with `StorageEncrypted: true` (KMS-backed), GCP Cloud SQL's default
encryption, or LUKS-encrypted volumes for a self-managed instance. This is
an infrastructure/provisioning requirement, not something this codebase can
enforce — call it out explicitly in deployment docs/runbooks and treat it as
a hard prerequisite for any environment holding real user data. Encryption
**in transit** to Postgres (`sslmode=require` or stronger on `DATABASE_URL`
in any non-local environment) is the complementary requirement and should
be verified alongside it.

**If a future field genuinely needs both encryption and no search
requirement** (e.g. a hypothetical private-notes field never touched by
full-text search), pgcrypto column encryption is the right tool then — this
decision is scoped to the fields that exist today, not a blanket rejection
of the technique.

**Log redaction** (the other half of this item): the audit found a concrete
health-data-in-logs bug, now fixed. The no-op push adapters
(`ConsolePushAdapter`, and the `FcmPushAdapter`/`WebPushAdapter` fallback
paths used whenever FCM/VAPID keys are absent — i.e. every local/dev
environment) used to log a notification's `title`/`body` verbatim via
string interpolation. Those fields carry caller-supplied content that can be
health-related — `calendar.service.ts` passes a calendar event's free-text
`description` straight through as the notification body, and a health-app
calendar entry can plausibly read like "Discuss abnormal Pap smear results".
Pino's `redact` config (`logger.config.ts`) only strips known JSON paths on
*structured* request/response log objects; it cannot touch a plain string
built via template-literal interpolation, which is exactly what these
adapters did — so the existing redact config could never have caught this
class of bug. Fixed by never interpolating the content into the log message
at all (only category + content *length* is logged). Proven by
`src/modules/notifications/delivery/log-redaction.spec.ts`, which asserts
against a real sensitive-content fixture and was verified to actually fail
against the old (reverted-and-restored) buggy code before being confirmed
fixed.

## 3. Transport, secrets, rate limiting, session revocation

- **TLS**: this process does not terminate TLS itself — it's designed to run
  behind a reverse proxy / load balancer (nginx, an ALB, Cloudflare, etc.)
  that terminates TLS 1.2+ and forwards plain HTTP internally, which is the
  standard pattern for a containerized Node API. There is nothing to
  "enable" in-process; the requirement is operational: **whatever fronts
  this API in any non-local environment must terminate TLS 1.2+ and forward
  `X-Forwarded-Proto`.**
- **`TRUST_PROXY_HOPS`** (new): Express's `trust proxy` setting was
  previously unconfigured, which meant `req.ip` would silently return the
  load balancer's address instead of the real client's the moment this API
  is deployed behind one — breaking per-IP rate limiting
  (`LoginThrottleService`, the `@AuthThrottle()` bucket) and making audit-log
  IPs meaningless. Now configurable via `TRUST_PROXY_HOPS` (default `0` = no
  trusted proxy, safe for local dev); set it to the *exact* number of
  proxies you control in production (see `src/common/bootstrap/trust-proxy.ts`
  and its rationale for why over-trusting is a spoofing vector). Unit-tested
  in `trust-proxy.spec.ts`.
- **Cookies**: not used anywhere in this API — access/refresh tokens are
  returned in the JSON response body (Bearer scheme), not cookies, so
  Secure/HttpOnly cookie flags don't apply. `credentials: true` on the CORS
  config is a harmless forward-compatible default (no cookie is ever set by
  this backend today).
- **Secrets**: every secret (JWT signing keys, FCM/VAPID credentials) is
  read exclusively from environment variables, validated at boot with a
  minimum length for JWT secrets (`src/config/env.validation.ts`) — the
  process refuses to start with a missing or placeholder-looking secret. A
  repo-wide grep found no hardcoded secrets.
- **Rate limiting**: the general per-route bucket and the stricter
  `@AuthThrottle()` bucket applied to every `/auth/*` route were previously
  backed by `@nestjs/throttler`'s default **in-memory** storage — correct
  for one instance, silently wrong the moment the API scales horizontally
  (each pod counts independently, multiplying the effective limit by pod
  count). Replaced with `RedisThrottlerStorage`
  (`src/infra/throttler/redis-throttler-storage.service.ts`): an atomic
  Lua-script fixed-window counter + block-key, matching
  `LoginThrottleService`'s own design. Because `ThrottlerGuard` is global
  (runs on every request), the storage **fails open** or Redis being down
  would take down the entire API, not just rate limiting — errors are
  caught and logged, and the request is allowed through. Unit-tested
  (including the fail-open path) in
  `redis-throttler-storage.service.spec.ts`.
- **Real bug found via the load test (task 9), fixed here**: `@nestjs/throttler`
  runs *every* named throttler configured on `ThrottlerModule` against
  *every* route by default — named throttlers are layered, always-on
  constraints, not alternatives a route picks between. `@AuthThrottle()`
  only ever told the `default` bucket to skip itself on auth routes; it
  never told every *other* route to skip the `auth` bucket. The result: the
  strict `auth` bucket (`AUTH_RATE_LIMIT_LIMIT`, default 10/60s) was
  silently rate-limiting **every endpoint in the entire API**, not just
  `/auth/*` — a plain 30-request seeding loop against `POST /water/logs`
  (no rate-limit decorators at all) started 429ing after the 10th request.
  This was invisible to the whole e2e suite because every single e2e spec
  file independently set `process.env.AUTH_RATE_LIMIT_LIMIT = '1000'` in
  its own setup to work around it — masking the symptom in eight different
  places without anyone tracing it to the root cause. Fixed by adding a
  `skipIf` to the `auth` throttler's config (`AppModule`) that checks a new
  metadata marker (`AUTH_THROTTLE_METADATA_KEY`, stamped by
  `@AuthThrottle()`) and skips the `auth` bucket entirely unless a route
  explicitly opts in. Regression-tested in `test/rate-limiting.e2e-spec.ts`
  — the one e2e spec that deliberately does *not* override
  `AUTH_RATE_LIMIT_LIMIT`, proving the real production default no longer
  leaks onto non-auth routes while still confirming `/auth/refresh` trips
  the bucket at exactly its configured limit.
- **Refresh-token reuse detection** and **log out of all devices**: built
  in Phase 3, re-verified here. Refresh tokens are opaque secrets hashed in
  the DB; rotation is atomic and race-safe (a guarded conditional update —
  see `AuthService.refresh()`); presenting an already-rotated token revokes
  the whole token family. `POST /auth/logout-all` revokes every non-revoked
  refresh token for the user. Both covered by `test/auth.e2e-spec.ts` and
  `src/modules/auth/auth.service.spec.ts`.

## 4. Data export & deletion

**Export completeness.** `GET /users/me/export` previously only covered the
account/auth tables registered in Phase 3 — none of the ten feature modules
built in Phases 5-9 (cycles, water, mood/sleep, diet, fitness, beauty,
calendar, notifications, insights, journal) had registered a `DataExporter`,
so the export silently omitted almost every table in the schema. Finalized
by adding one exporter per remaining domain (`src/modules/users/export/`) —
each a self-contained Prisma query scoped to `userId`, excluding
soft-deleted rows. These live alongside `AccountDataExporter` rather than
inside each feature module: a full-account export is fundamentally an
account-lifecycle concern, and having ten feature modules each export a
provider back to `UsersModule` would mean threading new cross-module imports
through the whole app for what's a handful of straightforward queries.

**The export must not bypass the journal lock.** Naively adding a
`JournalDataExporter` would have opened a new backdoor around the very
protection fixed in §1 (journal writes bypassing the PIN lock) — a full data
export, unlike a single `GET /journal/entries` call, is easy to overlook as
"this is the account owner's own request, so PIN-gating doesn't apply here."
It does: the whole point of the journal lock is that a valid JWT alone
(e.g. from a shared/stolen device left logged in) shouldn't be enough to
read private entries. `GET /users/me/export` now accepts an optional
`x-journal-unlock-token` header, threaded through
`AccountLifecycleService.exportData()` → the BullMQ job payload →
`JournalDataExporter`, which includes entry content only if the token is
present and valid (via the same `JournalLockService.assertUnlocked()` every
other journal route uses) — otherwise that section is present but marked
`{ excluded: true, reason: "..." }`, so the rest of the export still
completes. Because the unlock token now flows through a BullMQ job payload,
the `data-export` queue was given `removeOnComplete`/`removeOnFail` so it
never lingers in Redis job history after processing (previously unset —
a pre-existing minor retention gap, now closed for both this and every field
already in that payload).

**Deletion / hard purge.** `DELETE /users/me` soft-deletes immediately,
revokes every session, and schedules `AccountPurgeProcessor` at the
configured SLA. **Notification tokens** (`device_tokens`,
`push_subscriptions`) need no special handling — like every other table,
their `user_id` FK is `ON DELETE CASCADE`, so the final `user.delete()`
purges them automatically. **Object storage attachments** (journal photos)
needed new handling: `photoKey` is the *only* reference to an attachment,
and it disappears the moment the DB row is cascade-deleted, so
`AccountPurgeProcessor` now deletes every entry's photo
(`JournalStorage.deletePhoto()`, path-traversal-guarded since `photoKey` is
client-supplied) *before* deleting the user. In practice there is currently
no real upload endpoint writing files to disk (`photoKey` is stored as a
bare string with no corresponding file I/O anywhere in the codebase), so
`deletePhoto()` is a best-effort, ENOENT-tolerant no-op today — but the
mechanism is real and in place for when a genuine upload adapter lands.

**Proof.** `test/account-purge.e2e-spec.ts` seeds one row across every
user-owned table (cycles, water, mood/sleep, diet, fitness, beauty,
calendar, journal, insights, notifications, devices), requests deletion
through the real `DELETE /users/me` endpoint, promotes the resulting
30-day-delayed BullMQ job so the real `AccountPurgeProcessor` runs
immediately instead of waiting the full SLA in a test, and asserts every
seeded row is gone (count `0` across all tables) — plus that login with the
deleted account's former credentials now fails. The same file's export test
verifies section coverage and the unlock-token gating described above.

## 5. Graceful degradation (Redis unreachable)

Technically a reliability item (Phase 10's own brief files it separately
from security), but it surfaced during this pass and closes a gap in the
same "the app must not fail because a non-critical dependency is down"
principle as §3's rate-limiter fail-open fix, so it's recorded here too.

`test/graceful-degradation.e2e-spec.ts` boots the full app with a real,
reachable Postgres but a Redis URL that is never reachable
(`redis://127.0.0.1:1`), then proves signup, login, profile updates, water
logging, and period logging all still succeed — with the resulting rows
genuinely persisted, not just a 2xx while silently failing to write.

**A real bug surfaced writing this test — one worth calling out because the
existing code "worked" by every code-review-level check and still hung.**
`NotificationsService`'s public methods are documented and structured to
never *throw* (every one of them is a full try/catch), and period logging's
`cycles.service.ts` calls `notifications.schedule()` for
`period_approaching`/`ovulation_window` exactly as designed. But BullMQ
*requires* `maxRetriesPerRequest: null` on its Redis connections (for its
own blocking commands — see `infra/queue/redis-connection.util.ts`), and
with that setting, a `queue.add()`/`queue.remove()` call against an
unreachable Redis doesn't fail after a few attempts — it retries
*indefinitely*, with ioredis's default backoff. The promise never throws,
and it never resolves either. "Never throws" and "fails fast" turned out to
be two different guarantees, and only the first one was actually
implemented — period logging would have hung for as long as Redis stayed
down, not gracefully degraded. Fixed with `with-timeout.ts`, a small wrapper
bounding every BullMQ producer-side operation (`enqueueNotificationJob`,
plus `NotificationsService.cancel()`'s direct `queue.remove()`) to 3
seconds, after which it's treated as a failure by the try/catch that was
already there. This is deliberately scoped to *producer*-side calls (methods
called synchronously within another module's HTTP request) — BullMQ workers
are expected to keep retrying their own Redis connection indefinitely so
they resume processing without a restart once Redis recovers; that
reconnection behavior is correct and untouched.

## 6. Dependency & vulnerability scanning

Wired into `.github/workflows/ci.yml` two ways:

- **`npm audit --omit=dev --audit-level=high`** — scoped to production
  dependencies (the shipped attack surface; dev-only tooling like
  `@nestjs/cli`'s transitive `webpack`/`glob`/`inquirer` findings don't
  reach a running deployment) and gated at "high" severity.
- **Trivy** scans the actual built production Docker image — catching OS
  package (Alpine) vulnerabilities that `npm audit` can't see at all, not
  just the JS dependency tree.

**Current status (this pass):** production dependencies were 0 critical /
7 high / 26 moderate; two of the three high-severity findings
(`multer` DoS advisories, `lodash` code-injection via `_.template`) had
straightforward non-breaking fixes — both packages already had a patched
version available, just pinned older by `@nestjs/platform-express`'s and
various packages' own dependency trees — applied via npm `overrides` in
`package.json` (`multer` → `^2.2.0`, `lodash` → `^4.17.24`), taking
production dependencies to **0 high, 0 critical, 20 moderate**.

The remaining 20 moderate findings are transitive, and every one traces back
to either `firebase-admin` (currently pinned to the 12.x line; the fix
requires jumping to 14.x, a five-major upgrade of its own
`@google-cloud/firestore`/`@google-cloud/storage`/`uuid`/`gaxios` dependency
chain) or NestJS's own 10.x line (fixed in NestJS 11, itself a breaking
upgrade across every `@nestjs/*` package this project depends on). Neither
is a `npm audit fix --force`-away change worth making inside this hardening
pass — both are exactly the kind of major-version bump that needs its own
dedicated testing cycle, not a rushed sub-step of "add scanning to CI".
They're accepted, tracked risk: `--audit-level=high` means CI still fails
the moment any of these (or a new finding) crosses into "high", so this
isn't a silent gap — it's a deliberately scoped one, with the follow-up
work named here for whoever picks it up next.
