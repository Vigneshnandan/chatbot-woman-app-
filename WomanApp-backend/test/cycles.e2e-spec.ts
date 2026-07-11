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

describe('Cycles module (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  const email = `e2e-cycles-${randomUUID()}@example.com`;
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

  function buildCycleDates(): Array<{ startDate: string; endDate: string }> {
    const today = DateTime.now().setZone(timezone).startOf('day');
    const latestStart = today.minus({ days: 4 });
    const middleStart = latestStart.minus({ days: 28 });
    const earliestStart = middleStart.minus({ days: 28 });

    return [earliestStart, middleStart, latestStart].map((start) => ({
      startDate: start.toISODate()!,
      endDate: start.plus({ days: 4 }).toISODate()!,
    }));
  }

  it('logs three cycles, produces predictions, schedules reminders, and classifies the calendar correctly', async () => {
    const cycleDates = buildCycleDates();

    for (const [index, entry] of cycleDates.entries()) {
      await withAuth(api().post('/api/v1/cycles/periods'))
        .send({
          clientGeneratedId: randomUUID(),
          startDate: entry.startDate,
          endDate: entry.endDate,
          flowIntensity: index === 0 ? 'light' : 'medium',
        })
        .expect(201);
    }

    const stats = await withAuth(api().get('/api/v1/cycles/stats')).expect(200);
    expect(stats.body).toMatchObject({
      cycleLengths: [28, 28],
      averageCycleLength: 28,
      cycleLengthStdDev: 0,
      periodLengths: [5, 5, 5],
      averagePeriodLength: 5,
      completeCycleCount: 2,
    });

    const calendarMonth = DateTime.now().setZone(timezone).toFormat('yyyy-MM');
    const calendar = await withAuth(
      api().get('/api/v1/cycles/calendar').query({ month: calendarMonth }),
    ).expect(200);

    expect(calendar.body.currentCycleDay).toBe(5);
    expect(calendar.body.currentPhase).toBe('menstrual');

    const today = DateTime.now().setZone(timezone).startOf('day');
    const latestStart = today.minus({ days: 4 });
    const predictedStart = latestStart.plus({ days: 28 });
    const ovulationDay = predictedStart.minus({ days: 14 });
    const fertileDay = ovulationDay.minus({ days: 5 });

    const dayMap = new Map<string, string>(
      calendar.body.days.map(
        (day: { date: string; classification: string }) => [
          day.date,
          day.classification,
        ],
      ),
    );

    expect(dayMap.get(today.toISODate()!)).toBe('logged_period');
    expect(dayMap.get(predictedStart.toISODate()!)).toBe('predicted_period');
    expect(dayMap.get(ovulationDay.toISODate()!)).toBe('ovulation_day');
    expect(dayMap.get(fertileDay.toISODate()!)).toBe('fertile_window');

    const scheduledRows = await prisma.scheduledNotification.findMany({
      where: {
        userId,
        category: { in: ['period_approaching', 'ovulation_window'] },
      },
    });
    expect(scheduledRows).toHaveLength(2);
  });
});
