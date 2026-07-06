# Deployment & Horizontal Scaling

This documents the Phase 10 production-readiness verification for running
this API as more than one instance behind a load balancer, plus the
recommended migration-on-deploy pattern.

---

## 1. Statelessness verification

The core architectural principle is: **no session state lives in process
memory** — everything that needs to persist or be shared across requests
lives in Postgres or Redis, both external to the API process itself, so any
instance can serve any request.

A repo-wide grep for the classic anti-patterns found:

```bash
grep -rn "new Map(\|new Set(\|express-session\|connect-redis\|memorystore\|MemoryStore" src/ --include="*.ts"
grep -rn "private [a-zA-Z]* *= *\[\]\|private [a-zA-Z]* *= *{}" src/ --include="*.ts"
grep -rn "^let \|^var " src/ --include="*.ts"
```

Findings, all reviewed and confirmed safe:

- **`CategoryRegistryService.byKey`** (`src/modules/notifications/categories/category-registry.service.ts`)
  — a `Map` built once in the constructor from a static, compile-time list of
  category definitions, never mutated afterward. Identical on every
  instance/replica; equivalent to a constant, not session state.
- **`preferences.service.ts`'s `storedByCategory`** — a `Map` built fresh
  from a DB query inside a single method call, garbage-collected when the
  method returns. Never persisted across requests.
- **`auth.service.ts`'s `dummyHashPromise`** — the one genuinely
  module-level mutable variable in the codebase (a memoized argon2 hash used
  for the timing-safe login failure path — see the comment above it). This
  is intentionally *not* per-user or per-request data: it's the same
  universal value regardless of which replica computes it, needs no
  cross-replica consistency, and contains nothing about any specific user or
  session. Safe to have independently, redundantly computed once per
  process.

Every other form of "state" in this app already lives externally by
design, per the architecture established since Phase 1-4:

- **Auth sessions**: JWT access tokens are stateless by construction;
  refresh tokens, their rotation state, and revocation are rows in
  `refresh_tokens` (Postgres) — see `AuthService`.
- **Rate limiting**: `RedisThrottlerStorage` (Phase 10) and
  `LoginThrottleService` (Phase 3) — both Redis-backed, not in-memory.
  (The in-memory default `@nestjs/throttler` storage this replaced would
  have silently multiplied the effective rate limit by replica count — see
  `docs/security.md` §3.)
- **Dashboard cache**: `DashboardCacheService` — Redis, with a best-effort
  try/catch (cache misses just recompute, never break the request).
- **Job scheduling**: BullMQ queues (`account-purge`, `data-export`,
  `notifications`) — Redis-backed; any replica's worker can pick up any job.
- **Journal lock sessions**: `journal_lock_sessions` — Postgres, keyed by a
  hashed token, checked by whichever replica handles the request.

## 2. Migrations on deploy

**Migrations run once, as an explicit deploy-pipeline step — never from the
application container's own startup command.** This is intentional: with N
replicas rolling out simultaneously, having every replica run
`prisma migrate deploy` from its own `CMD`/entrypoint means N processes race
to apply the same migration. Prisma does guard this with an internal
advisory lock (so it wouldn't actually corrupt anything — losing replicas
just wait, see the lock, and no-op), but it's still the wrong place for it:
migrations should complete *before* new application code that depends on
the new schema starts receiving traffic, not racing against it.

The recommended sequence (see `.github/workflows/ci.yml`'s `deploy` stage):

```bash
npm run prisma:deploy    # `prisma migrate deploy` — applies pending migrations only
# then, and only then: roll out the new application image
```

`prisma migrate deploy` (unlike `prisma migrate dev`) never prompts, never
generates new migrations, and never resets anything — it only applies
migrations already committed to `prisma/migrations/`, making it safe to run
non-interactively in CI/CD.

## 3. Dockerfile

Multi-stage (`base` → `deps` → `development` / `build` → `production`),
documented in the file itself:

- **Non-root**: the `production` stage runs as the built-in `node` user, not
  root.
- **`tini`** as PID 1, for correct signal forwarding (`SIGTERM` on
  `docker stop` / a Kubernetes pod eviction reaches the Node process
  directly, so `app.enableShutdownHooks()` — Prisma/Redis connections
  closing cleanly — actually runs, rather than the process being force-killed).
- **`HEALTHCHECK`** hits `/health` (liveness) using Node's own `http`
  module — no `curl`/`wget` in this alpine image, and no new dependency
  needed to add one. This is a Docker/ECS-level signal; a Kubernetes
  deployment should still configure its own `livenessProbe`/`readinessProbe`
  hitting `/health` and `/ready` directly rather than relying on this alone.

**A real, previously-untested bug was found and fixed while verifying this
image actually runs** (this Dockerfile had apparently never been built and
run end-to-end before — see the phase's own note on the pre-existing "config
for running migrations on deploy" gap): two separate issues, each masked by
the app's own graceful-degradation design, meant the production container
booted "successfully" while Postgres was **permanently unreachable**.

1. **`deps` never copied `prisma/`.** `npm ci` triggers this project's own
   `postinstall` (`prisma generate`), which needs `prisma/schema.prisma`
   present — the stage only copied `package.json`/`package-lock.json`, so
   the build failed outright once this project actually depended on
   `prisma generate` running (Phase 2 onward). Fixed by copying `prisma/`
   into the `deps` stage before `npm ci`.
2. **Prisma's query engine couldn't load at runtime.** `node:20-alpine`
   ships OpenSSL 3.x but has no `openssl`/`libssl` package installed by
   default. Without it, `prisma generate` can't detect which engine binary
   to bundle and silently defaults to an older, incompatible one
   (`libquery_engine-linux-musl.so.node`, which needs `libssl.so.1.1` — a
   library that doesn't exist on this image at all); separately, even the
   *correct* engine (`linux-musl-openssl-3.0.x`) still needs `libssl.so.3`
   present in the container to dynamically link against at runtime. The
   container booted regardless — `PrismaService.onModuleInit()` catches the
   connection failure and logs a warning rather than crashing (Phase 1's
   graceful-degradation design) — so this silently produced a container that
   *looked* healthy (process up, `/health` returns 200) while `/ready` would
   report Postgres permanently down and every DB-touching request would
   fail. Fixed two ways together: `generator client` in
   `prisma/schema.prisma` now explicitly lists
   `binaryTargets = ["native", "linux-musl-openssl-3.0.x"]` so the correct
   engine is always bundled regardless of the build environment's own
   (occasionally wrong) auto-detection, and both the `base` and `production`
   stages `apk add openssl` so the shared library the engine links against
   actually exists at runtime.

Verified by building the `production` target, running it attached to the
docker-compose network with real Postgres/Redis, and confirming `/health`,
`/ready` (both dependencies reporting `up`), a real `POST /auth/signup`
round-trip, and the `HEALTHCHECK` directive itself all succeed — not just
that the process starts.
