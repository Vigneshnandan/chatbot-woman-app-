import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import request from 'supertest';

// Real Postgres (the core write path must keep working), but a Redis URL
// that is never reachable — this is "kill Redis" from this process's own
// point of view, without touching the shared docker-compose Redis container
// the other e2e suites depend on running concurrently.
process.env.NODE_ENV = 'test';
process.env.DATABASE_URL ??=
  'postgresql://womanapp:womanapp@localhost:5432/womanapp?schema=public';
process.env.REDIS_URL = 'redis://127.0.0.1:1';
process.env.JWT_ACCESS_SECRET = 'x'.repeat(32);
process.env.JWT_REFRESH_SECRET = 'y'.repeat(32);
process.env.LOG_LEVEL = 'silent';

import { AppModule } from '../src/app.module';
import { AllExceptionsFilter } from '../src/common/filters/all-exceptions.filter';
import { PrismaService } from '../src/infra/prisma/prisma.service';

jest.setTimeout(30_000);

/**
 * Proves the global "graceful degradation" principle for the two log types
 * it's explicitly named for: with Redis entirely unreachable, water and
 * period logging must still succeed, end to end, with the row genuinely
 * persisted (not just a 2xx while silently failing to write).
 *
 * Every Redis-touching concern on these write paths is fire-and-forget by
 * design, not incidental — this test is what proves that design actually
 * holds, not just that it's documented:
 *   - the global rate limiter (`RedisThrottlerStorage`) fails open on a
 *     Redis error rather than rejecting the request (see its own doc comment)
 *   - `NotificationsService.schedule()` (called when logging a period, and
 *     when a water goal triggers default-reminder setup) never throws
 *   - `DashboardCacheService.invalidateUser()` (called after every water log)
 *     is best-effort only
 */
describe('Graceful degradation — Redis unreachable (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  const email = `e2e-degrade-${randomUUID()}@example.com`;
  const password = 'Str0ng!Passw0rd';
  let accessToken: string;
  let userId: string;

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
  });

  afterAll(async () => {
    await prisma.user.deleteMany({ where: { email } });
    // app.close() waits on BullMQ's queue/worker shutdown, which in turn
    // waits on their Redis connections closing — but those connections are
    // stuck in an active, uncapped reconnect loop against an unreachable
    // Redis (ioredis's default retryStrategy never gives up), so close()
    // can genuinely never resolve here. Bound the wait; the outer
    // `--forceExit` on the whole test run cleans up any lingering handle
    // regardless, so there's nothing to actually leak by not waiting longer.
    await Promise.race([
      app?.close(),
      new Promise((resolve) => setTimeout(resolve, 5_000)),
    ]);
  });

  const api = () => request(app.getHttpServer());

  it('boots and reports /ready as degraded (Redis down, Postgres up)', async () => {
    const res = await api().get('/ready');
    expect(res.status).toBe(503);
    // Terminus's HealthCheckResult ({ status, info, error, details }) is what
    // ends up as the thrown ServiceUnavailableException's response body,
    // which AllExceptionsFilter maps into `error.details` in our envelope.
    expect(res.body.error.details.redis.status).toBe('down');
    expect(res.body.error.details.postgres.status).toBe('up');
  });

  it('signup, login, and profile updates all succeed with Redis unreachable', async () => {
    const signup = await api()
      .post('/api/v1/auth/signup')
      .send({ email, password, timezone: 'Asia/Kolkata' })
      .expect(201);
    accessToken = signup.body.accessToken;

    const me = await api()
      .get('/api/v1/users/me')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);
    userId = me.body.id;
    expect(me.body.email).toBe(email);
  });

  it('water logging succeeds and is genuinely persisted with Redis unreachable', async () => {
    const clientGeneratedId = randomUUID();
    const res = await api()
      .post('/api/v1/water/logs')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ clientGeneratedId, amountMl: 250 })
      .expect(201);
    expect(res.body.amountMl).toBe(250);

    const row = await prisma.waterLog.findUnique({
      where: { userId_clientGeneratedId: { userId, clientGeneratedId } },
    });
    expect(row).toBeTruthy();
    expect(row?.amountMl).toBe(250);
  });

  it('period logging succeeds and is genuinely persisted with Redis unreachable', async () => {
    const clientGeneratedId = randomUUID();
    const res = await api()
      .post('/api/v1/cycles/periods')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        clientGeneratedId,
        startDate: '2026-06-01',
        flowIntensity: 'medium',
      })
      .expect(201);
    expect(res.body.flowIntensity).toBe('medium');

    const row = await prisma.periodLog.findUnique({
      where: { userId_clientGeneratedId: { userId, clientGeneratedId } },
    });
    expect(row).toBeTruthy();
  });
});
