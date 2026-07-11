import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import request from 'supertest';

// Unlike app.e2e-spec.ts (which deliberately uses unreachable DB/Redis to
// exercise graceful degradation), the auth flow needs real Postgres + Redis —
// BullMQ workers for account-purge/data-export run in-process, and Phase 2's
// seed data (the "user" role) must already exist. Point at the same
// docker-compose services `.env` uses locally.
process.env.NODE_ENV = 'test';
process.env.DATABASE_URL ??=
  'postgresql://womanapp:womanapp@localhost:5432/womanapp?schema=public';
process.env.REDIS_URL ??= 'redis://localhost:6379';
process.env.JWT_ACCESS_SECRET = 'x'.repeat(32);
process.env.JWT_REFRESH_SECRET = 'y'.repeat(32);
process.env.LOG_LEVEL = 'silent';
// This suite legitimately fires far more requests at /auth/* in a few
// seconds than the production default (10/60s) allows — loosen it here
// rather than weakening the real default.
process.env.AUTH_RATE_LIMIT_LIMIT = '1000';

import { AppModule } from '../src/app.module';
import { AllExceptionsFilter } from '../src/common/filters/all-exceptions.filter';
import { PrismaService } from '../src/infra/prisma/prisma.service';
import { RedisService } from '../src/infra/redis/redis.service';
import {
  LOGIN_THROTTLE_PREFIX,
  MAILER,
} from '../src/modules/auth/auth.constants';

jest.setTimeout(30_000);

describe('Auth lifecycle (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  const email = `e2e-${randomUUID()}@example.com`;
  // Reassigned after the password-reset test so later tests keep working.
  let password = 'Str0ng!Passw0rd';

  // Captures what the (real) console mailer would have logged, so the
  // password-reset e2e test can retrieve the single-use token without
  // scraping logs — the raw token is never persisted anywhere else.
  let capturedResetUrl: string | undefined;
  const stubMailer = {
    sendPasswordResetEmail: jest.fn(
      async (params: { resetUrl: string }): Promise<void> => {
        capturedResetUrl = params.resetUrl;
      },
    ),
  };

  beforeAll(async () => {
    const moduleRef: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(MAILER)
      .useValue(stubMailer)
      .compile();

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

    // The login-throttle Redis keys persist across test runs against the
    // real, shared Redis container — flush them so a prior run's deliberate
    // wrong-password attempts (from the same loopback IP) can't trip this
    // run's lockout.
    const redis = app.get(RedisService);
    const keys = await redis.connection.keys(`${LOGIN_THROTTLE_PREFIX}:*`);
    if (keys.length > 0) {
      await redis.connection.del(...keys);
    }
  });

  afterAll(async () => {
    // Keep the local dev DB tidy across repeated runs; cascade deletes every
    // related row (refresh tokens, profile, audit logs, ...).
    await prisma.user.deleteMany({ where: { email } });
    await app?.close();
  });

  const api = () => request(app.getHttpServer());

  it('signup creates an account and returns a token pair', async () => {
    const res = await api()
      .post('/api/v1/auth/signup')
      .send({ email, password, timezone: 'Asia/Kolkata' })
      .expect(201);

    expect(res.body).toMatchObject({ tokenType: 'Bearer' });
    expect(typeof res.body.accessToken).toBe('string');
    expect(typeof res.body.refreshToken).toBe('string');
  });

  it('rejects a duplicate signup with the same email', async () => {
    const res = await api()
      .post('/api/v1/auth/signup')
      .send({ email, password })
      .expect(409);
    expect(res.body.error.code).toBe('EMAIL_ALREADY_REGISTERED');
  });

  it('login with correct credentials returns a fresh token pair', async () => {
    const res = await api()
      .post('/api/v1/auth/login')
      .send({ email, password })
      .expect(200);
    expect(typeof res.body.accessToken).toBe('string');
    expect(typeof res.body.refreshToken).toBe('string');
  });

  it('rejects login with the wrong password', async () => {
    const res = await api()
      .post('/api/v1/auth/login')
      .send({ email, password: 'WrongPassw0rd!' })
      .expect(401);
    expect(res.body.error.code).toBe('INVALID_CREDENTIALS');
  });

  it('the access token authenticates GET /users/me', async () => {
    const login = await api()
      .post('/api/v1/auth/login')
      .send({ email, password })
      .expect(200);

    const res = await api()
      .get('/api/v1/users/me')
      .set('Authorization', `Bearer ${login.body.accessToken}`)
      .expect(200);

    expect(res.body.email).toBe(email);
    expect(res.body.profile.timezone).toBe('Asia/Kolkata');
  });

  it('rejects requests with no Authorization header', async () => {
    await api().get('/api/v1/users/me').expect(401);
  });

  it('Google Sign-In responds 503 when not configured (no GOOGLE_CLIENT_ID)', async () => {
    const res = await api()
      .post('/api/v1/auth/google')
      .send({ idToken: 'irrelevant' })
      .expect(503);
    expect(res.body.error.code).toBe('GOOGLE_SIGNIN_NOT_CONFIGURED');
  });

  it('forgot-password + reset-password: single-use token, revokes existing sessions, allows login with the new password', async () => {
    const login = await api()
      .post('/api/v1/auth/login')
      .send({ email, password })
      .expect(200);

    await api()
      .post('/api/v1/auth/forgot-password')
      .send({ email })
      .expect(204);
    expect(capturedResetUrl).toBeTruthy();
    const token = new URL(capturedResetUrl!).searchParams.get('token');
    expect(token).toBeTruthy();

    const newPassword = 'N3wStr0ng!Passw0rd';
    await api()
      .post('/api/v1/auth/reset-password')
      .send({ token, newPassword })
      .expect(204);

    // Resetting the password revokes every pre-existing session.
    await api()
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: login.body.refreshToken })
      .expect(401);

    // Old password no longer works; new password does.
    await api()
      .post('/api/v1/auth/login')
      .send({ email, password })
      .expect(401);
    await api()
      .post('/api/v1/auth/login')
      .send({ email, password: newPassword })
      .expect(200);
    password = newPassword;

    // The token is single-use — replaying it is rejected even though the
    // account's password already changed.
    await api()
      .post('/api/v1/auth/reset-password')
      .send({ token, newPassword: 'AnotherOne1!' })
      .expect(401);
  });

  it('forgot-password responds identically for an unknown email (no enumeration)', async () => {
    await api()
      .post('/api/v1/auth/forgot-password')
      .send({ email: `does-not-exist-${randomUUID()}@example.com` })
      .expect(204);
  });

  it('refresh rotates the token and the old refresh token can no longer be used (reuse detection)', async () => {
    const login = await api()
      .post('/api/v1/auth/login')
      .send({ email, password })
      .expect(200);
    const originalRefreshToken = login.body.refreshToken;

    const refreshed = await api()
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: originalRefreshToken })
      .expect(200);
    expect(refreshed.body.refreshToken).not.toBe(originalRefreshToken);

    // The new token works for a further refresh.
    const refreshedAgain = await api()
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: refreshed.body.refreshToken })
      .expect(200);
    expect(refreshedAgain.body.accessToken).toBeTruthy();

    // Replaying the ORIGINAL (already-rotated) token is reuse: rejected...
    const reuseAttempt = await api()
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: originalRefreshToken })
      .expect(401);
    expect(reuseAttempt.body.error.code).toBe('REFRESH_TOKEN_REUSED');

    // ...and the whole family (including the most recently rotated token) is
    // now revoked as a precaution. That token still exists (just revoked), so
    // presenting it again hits the same reuse path, not "unknown token".
    const familyRevoked = await api()
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: refreshedAgain.body.refreshToken })
      .expect(401);
    expect(familyRevoked.body.error.code).toBe('REFRESH_TOKEN_REUSED');
  });

  it('logout revokes only the presented refresh token', async () => {
    const login = await api()
      .post('/api/v1/auth/login')
      .send({ email, password })
      .expect(200);

    await api()
      .post('/api/v1/auth/logout')
      .set('Authorization', `Bearer ${login.body.accessToken}`)
      .send({ refreshToken: login.body.refreshToken })
      .expect(204);

    // The token row still exists (just revoked) — presenting it again hits
    // the same reuse-guard path a rotated-away token would.
    const res = await api()
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: login.body.refreshToken })
      .expect(401);
    expect(res.body.error.code).toBe('REFRESH_TOKEN_REUSED');
  });

  it('logout-all revokes every active session', async () => {
    const sessionA = await api()
      .post('/api/v1/auth/login')
      .send({ email, password })
      .expect(200);
    const sessionB = await api()
      .post('/api/v1/auth/login')
      .send({ email, password })
      .expect(200);

    await api()
      .post('/api/v1/auth/logout-all')
      .set('Authorization', `Bearer ${sessionA.body.accessToken}`)
      .expect(204);

    await api()
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: sessionA.body.refreshToken })
      .expect(401);
    await api()
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: sessionB.body.refreshToken })
      .expect(401);
  });

  it("GET /users/me/export returns the account's data as JSON", async () => {
    const login = await api()
      .post('/api/v1/auth/login')
      .send({ email, password })
      .expect(200);

    const res = await api()
      .get('/api/v1/users/me/export')
      .set('Authorization', `Bearer ${login.body.accessToken}`)
      .expect(200);

    expect(res.body.data.account.user.email).toBe(email);
    expect(res.body.data.account.profile.timezone).toBe('Asia/Kolkata');
  });

  it('DELETE /users/me schedules deletion and revokes existing sessions', async () => {
    const login = await api()
      .post('/api/v1/auth/login')
      .send({ email, password })
      .expect(200);

    const res = await api()
      .delete('/api/v1/users/me')
      .set('Authorization', `Bearer ${login.body.accessToken}`)
      .expect(202);
    expect(res.body.purgeScheduledFor).toBeTruthy();

    // Deletion revokes all sessions immediately, including the one just used.
    await api()
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: login.body.refreshToken })
      .expect(401);

    // And the account can no longer log in while pending deletion.
    await api()
      .post('/api/v1/auth/login')
      .send({ email, password })
      .expect(401);
  });
});
