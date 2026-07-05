import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { DateTime } from 'luxon';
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
import { RedisService } from '../src/infra/redis/redis.service';
import { LOGIN_THROTTLE_PREFIX } from '../src/modules/auth/auth.constants';

jest.setTimeout(30_000);

describe('Water module (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  const email = `e2e-water-${randomUUID()}@example.com`;
  const password = 'Str0ng!Passw0rd';
  const timezone = 'Asia/Kolkata';
  let accessToken = '';
  let userId = '';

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

    const redis = app.get(RedisService);
    const keys = await redis.connection.keys(`${LOGIN_THROTTLE_PREFIX}:*`);
    if (keys.length > 0) {
      await redis.connection.del(...keys);
    }

    const signup = await request(app.getHttpServer())
      .post('/api/v1/auth/signup')
      .send({ email, password, timezone })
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

  function localStartFromNow(daysAgo: number): DateTime {
    return DateTime.now()
      .setZone(timezone)
      .startOf('day')
      .minus({ days: daysAgo });
  }

  it('sets a default reminder schedule, logs water across three local days, and returns correct today/history state', async () => {
    await withAuth(api().patch('/api/v1/water/goal'))
      .send({ goalMl: 2000 })
      .expect(200);

    const schedules = await prisma.scheduledNotification.findMany({
      where: { userId, category: 'water_reminder' },
      orderBy: { referenceId: 'asc' },
    });
    expect(schedules).toHaveLength(7);
    expect(schedules.map((row) => row.referenceId)).toEqual([
      '08:00',
      '10:00',
      '12:00',
      '14:00',
      '16:00',
      '18:00',
      '20:00',
    ]);

    const logDates = [2, 1, 0].map((daysAgo) => localStartFromNow(daysAgo));
    for (const day of logDates) {
      await withAuth(api().post('/api/v1/water/logs'))
        .send({
          clientGeneratedId: randomUUID(),
          presetAmountMl: 250,
          occurredAt: day.plus({ hours: 9 }).toUTC().toISO(),
        })
        .expect(201);

      await withAuth(api().post('/api/v1/water/logs'))
        .send({
          clientGeneratedId: randomUUID(),
          amountMl: 1750,
          occurredAt: day.plus({ hours: 12 }).toUTC().toISO(),
        })
        .expect(201);
    }

    const today = await withAuth(api().get('/api/v1/water/today')).expect(200);
    expect(today.body).toMatchObject({
      totalMl: 2000,
      goalMl: 2000,
      percentProgress: 100,
      companion: {
        stage: 'bloom',
        streak: 3,
        nextMilestone: 7,
      },
    });

    const history = await withAuth(
      api().get('/api/v1/water/history').query({ range: 'daily' }),
    ).expect(200);

    expect(history.body.range).toBe('daily');
    expect(history.body.series).toHaveLength(3);
    expect(
      history.body.series.map((row: { totalMl: number }) => row.totalMl),
    ).toEqual([2000, 2000, 2000]);
  });
});
