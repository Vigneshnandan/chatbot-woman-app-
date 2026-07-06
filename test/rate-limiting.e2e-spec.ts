import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import request from 'supertest';

process.env.NODE_ENV = 'test';
process.env.DATABASE_URL ??=
  'postgresql://womanapp:womanapp@localhost:5432/womanapp?schema=public';
process.env.REDIS_URL ??= 'redis://localhost:6379';
process.env.JWT_ACCESS_SECRET = 'x'.repeat(32);
process.env.JWT_REFRESH_SECRET = 'y'.repeat(32);
process.env.LOG_LEVEL = 'silent';
// Deliberately NOT overridden here (unlike every other e2e spec) — this
// suite exists specifically to prove the real, unmodified default
// (AUTH_RATE_LIMIT_LIMIT=10, from .env.example) no longer leaks onto
// non-auth routes. Every other spec sets this to 1000 to work around
// exactly the bug this file guards against; see the regression note below.

import { AppModule } from '../src/app.module';
import { AllExceptionsFilter } from '../src/common/filters/all-exceptions.filter';
import { PrismaService } from '../src/infra/prisma/prisma.service';
import { RedisService } from '../src/infra/redis/redis.service';

jest.setTimeout(30_000);

/**
 * Regression test for a real bug found via `scripts/load-test.js`: a plain
 * 30-request seeding loop against `POST /water/logs` (a route with no
 * rate-limit decorators at all) started returning 429 after the 10th
 * request — the production default for `AUTH_RATE_LIMIT_LIMIT`, not
 * `RATE_LIMIT_LIMIT` (120). Root cause: `@nestjs/throttler` runs *every*
 * named throttler configured on `ThrottlerModule` against *every* route by
 * default — named throttlers are layered, always-on constraints, not
 * alternatives a route picks between. The strict `auth` bucket
 * (`@AuthThrottle()`'s bucket) was therefore silently rate-limiting the
 * entire API to 10 req/60s per route per IP, not just the auth routes it
 * was meant for. Every other e2e spec in this suite masked this by setting
 * `process.env.AUTH_RATE_LIMIT_LIMIT = '1000'` in its own setup — which
 * hid the bug's *symptom* in tests without anyone tracing it to the root
 * cause. Fixed via a `skipIf` on the `auth` throttler config
 * (`AppModule`) that checks a metadata marker `@AuthThrottle()` now stamps
 * (`AUTH_THROTTLE_METADATA_KEY`), so `auth` only ever applies to routes
 * that explicitly opt in.
 */
describe('Rate limiting scope (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  const email = `e2e-ratelimit-${randomUUID()}@example.com`;
  const password = 'Str0ng!Passw0rd';
  let accessToken = '';

  beforeAll(async () => {
    const moduleRef: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1', { exclude: ['health', 'ready'] });
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    app.useGlobalFilters(new AllExceptionsFilter());
    await app.init();

    prisma = app.get(PrismaService);

    // Clear any leftover throttle counters from other spec files/runs that
    // might share the same IP-derived key within the same 60s window.
    const redis = app.get(RedisService);
    const keys = await redis.connection.keys('throttle:*');
    if (keys.length > 0) {
      await redis.connection.del(...keys);
    }

    const signup = await request(app.getHttpServer())
      .post('/api/v1/auth/signup')
      .send({ email, password, timezone: 'Asia/Kolkata' })
      .expect(201);
    accessToken = signup.body.accessToken;
  });

  afterAll(async () => {
    // The second test deliberately trips the `auth` bucket's block for
    // POST /auth/refresh, tracked by IP — every e2e suite runs from the
    // same loopback IP against the same real (shared) Redis, so a live
    // block key here would otherwise bleed into whichever other suite
    // happens to call /auth/refresh next. Clear it so this suite doesn't
    // leak state into its neighbors.
    const redis = app.get(RedisService);
    const keys = await redis.connection.keys('throttle:*');
    if (keys.length > 0) {
      await redis.connection.del(...keys);
    }
    await prisma.user.deleteMany({ where: { email } });
    await app?.close();
  });

  it('does not rate-limit a non-auth route at the auth bucket size (10)', async () => {
    // AUTH_RATE_LIMIT_LIMIT defaults to 10 — fire 15 requests at a plain,
    // undecorated route and confirm every single one succeeds. Before the
    // fix, request #11 onward returned 429 here.
    for (let i = 0; i < 15; i++) {
      await request(app.getHttpServer())
        .post('/api/v1/water/logs')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ clientGeneratedId: randomUUID(), amountMl: 100 })
        .expect(201);
    }
  });

  it('still rate-limits an auth route at the auth bucket size (10)', async () => {
    // Confirm the fix didn't disable the `auth` bucket entirely. Uses
    // POST /auth/refresh with a garbage token — @AuthThrottle() is applied
    // at the controller level so this route carries it too, and (unlike
    // /auth/login) refresh failures aren't also gated by
    // LoginThrottleService's separate per-account lockout, so a 429 here
    // can only come from the `auth` throttler bucket itself.
    let sawRateLimited = false;
    for (let i = 0; i < 15; i++) {
      const res = await request(app.getHttpServer())
        .post('/api/v1/auth/refresh')
        .send({ refreshToken: `not-a-real-token-${i}` });
      if (res.status === 429) {
        sawRateLimited = true;
        expect(res.body.error.code).toBe('RATE_LIMITED');
        break;
      }
      expect(res.status).toBe(401);
    }
    expect(sawRateLimited).toBe(true);
  });
});
