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
process.env.AUTH_RATE_LIMIT_LIMIT = '1000';

import { AppModule } from '../src/app.module';
import { AllExceptionsFilter } from '../src/common/filters/all-exceptions.filter';
import { PrismaService } from '../src/infra/prisma/prisma.service';

jest.setTimeout(30_000);

describe('Dashboard + sync (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let accessToken: string;
  let userId: string;

  const email = `e2e-dashboard-${randomUUID()}@example.com`;
  const password = 'Str0ng!Passw0rd';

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

    const signup = await request(app.getHttpServer())
      .post('/api/v1/auth/signup')
      .send({ email, password, timezone: 'Asia/Kolkata' })
      .expect(201);
    accessToken = signup.body.accessToken;

    const me = await request(app.getHttpServer())
      .get('/api/v1/users/me')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);
    userId = me.body.id;
  });

  afterAll(async () => {
    await prisma.user.deleteMany({ where: { email } });
    await app?.close();
  });

  const api = () => request(app.getHttpServer());
  const withAuth = <T extends request.Test>(req: T): T =>
    req.set('Authorization', `Bearer ${accessToken}`) as T;

  it('returns the phase-1 dashboard cards', async () => {
    const res = await withAuth(api().get('/api/v1/dashboard')).expect(200);

    const keys = res.body.cards.map((card: { key: string }) => card.key);
    expect(keys).toEqual(
      expect.arrayContaining(['water_today', 'cycle_status', 'daily_tip']),
    );
  });

  it('invalidates the dashboard cache when a new log is written', async () => {
    const before = await withAuth(api().get('/api/v1/dashboard')).expect(200);
    const beforeWater = before.body.cards.find(
      (card: { key: string }) => card.key === 'water_today',
    );

    await withAuth(api().post('/api/v1/water/logs'))
      .send({ clientGeneratedId: randomUUID(), amountMl: 500 })
      .expect(201);

    const after = await withAuth(api().get('/api/v1/dashboard')).expect(200);
    const afterWater = after.body.cards.find(
      (card: { key: string }) => card.key === 'water_today',
    );

    expect(afterWater.data.totalMl).toBe(
      (beforeWater?.data?.totalMl ?? 0) + 500,
    );
  });

  it('replaying the same sync batch does not create duplicates', async () => {
    const periodId = randomUUID();
    const waterId = randomUUID();
    const moodId = randomUUID();
    const occurredAt = new Date().toISOString();

    const batch = {
      operations: [
        {
          module: 'period',
          op: 'create',
          clientGeneratedId: periodId,
          occurredAt,
          payload: { flowIntensity: 'medium' },
        },
        {
          module: 'water',
          op: 'create',
          clientGeneratedId: waterId,
          occurredAt,
          payload: { amountMl: 250 },
        },
        {
          module: 'mood',
          op: 'create',
          clientGeneratedId: moodId,
          occurredAt,
          payload: { score: 4, tags: ['calm'] },
        },
      ],
    };

    await withAuth(api().post('/api/v1/sync/batch')).send(batch).expect(207);
    const replay = await withAuth(api().post('/api/v1/sync/batch'))
      .send(batch)
      .expect(207);
    expect(
      replay.body.results.every((item: { success: boolean }) => item.success),
    ).toBe(true);

    expect(
      await prisma.periodLog.count({
        where: { userId, clientGeneratedId: periodId },
      }),
    ).toBe(1);
    expect(
      await prisma.waterLog.count({
        where: { userId, clientGeneratedId: waterId },
      }),
    ).toBe(1);
    expect(
      await prisma.moodLog.count({
        where: { userId, clientGeneratedId: moodId },
      }),
    ).toBe(1);

    const changes = await withAuth(api().get('/api/v1/sync/changes')).expect(
      200,
    );
    expect(changes.body.changes.length).toBeGreaterThanOrEqual(3);
    expect(changes.body.nextCursor).toBeTruthy();
  });
});
