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

describe('Phase 9 modules (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  const email = `e2e-phase9-${randomUUID()}@example.com`;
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
    if (keys.length > 0) await redis.connection.del(...keys);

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

    await prisma.userProfile.update({
      where: { userId },
      data: { heightCm: 165, weightKg: 68 },
    });
  });

  afterAll(async () => {
    await prisma.user.deleteMany({ where: { email } });
    await app?.close();
  });

  const api = () => request(app.getHttpServer());
  const withAuth = <T extends request.Test>(req: T): T =>
    req.set('Authorization', `Bearer ${accessToken}`) as T;

  it('logs diet data, computes BMI, and exposes diet dashboard state', async () => {
    await withAuth(api().patch('/api/v1/diet/goal'))
      .send({ dailyCalorieGoal: 2100 })
      .expect(200);
    await withAuth(api().post('/api/v1/diet/meals'))
      .send({
        clientGeneratedId: randomUUID(),
        occurredAt: DateTime.now().toUTC().toISO(),
        mealName: 'Dal rice',
        calories: 650,
        mealType: 'lunch',
        proteinG: 22,
      })
      .expect(201);
    await withAuth(api().post('/api/v1/weight/logs'))
      .send({
        clientGeneratedId: randomUUID(),
        occurredAt: DateTime.now().toUTC().toISO(),
        weightKg: 68,
      })
      .expect(201);

    const bmi = await withAuth(api().get('/api/v1/diet/bmi')).expect(200);
    expect(bmi.body).toMatchObject({
      bmi: 25,
      category: 'overweight',
    });
    expect(bmi.body.disclaimer).toContain('not a diagnosis');

    const today = await withAuth(api().get('/api/v1/diet/today')).expect(200);
    expect(today.body).toMatchObject({
      caloriesConsumed: 650,
      dailyCalorieGoal: 2100,
      remainingCalories: 1450,
    });
  });

  it('logs fitness, estimates calories, and stores one manual step value per local day', async () => {
    const exercise = await withAuth(api().post('/api/v1/fitness/exercise/logs'))
      .send({
        clientGeneratedId: randomUUID(),
        occurredAt: DateTime.now().toUTC().toISO(),
        type: 'running',
        durationMinutes: 30,
        intensity: 'medium',
      })
      .expect(201);
    expect(exercise.body.caloriesBurned).toBe(333);

    const firstSteps = await withAuth(api().put('/api/v1/fitness/steps'))
      .send({
        clientGeneratedId: randomUUID(),
        localDate: DateTime.now().setZone(timezone).toISODate(),
        steps: 7000,
      })
      .expect(200);
    const secondSteps = await withAuth(api().put('/api/v1/fitness/steps'))
      .send({
        clientGeneratedId: randomUUID(),
        localDate: DateTime.now().setZone(timezone).toISODate(),
        steps: 9000,
      })
      .expect(200);
    expect(secondSteps.body.id).toBe(firstSteps.body.id);
    expect(secondSteps.body.steps).toBe(9000);
  });

  it('schedules routine and repurchase reminders through notifications', async () => {
    const routine = await withAuth(api().post('/api/v1/beauty/routines'))
      .send({
        clientGeneratedId: randomUUID(),
        name: 'PM skincare',
        category: 'skincare',
        reminderLocalTime: '21:30',
      })
      .expect(201);
    await withAuth(
      api().post(`/api/v1/beauty/routines/${routine.body.id}/steps`),
    )
      .send({
        clientGeneratedId: randomUUID(),
        stepOrder: 1,
        title: 'Cleanser',
      })
      .expect(201);
    await withAuth(
      api().post(`/api/v1/beauty/routines/${routine.body.id}/completions`),
    )
      .send({
        clientGeneratedId: randomUUID(),
        occurredAt: DateTime.now().toUTC().toISO(),
      })
      .expect(201);
    const purchase = await withAuth(
      api().post('/api/v1/beauty/products/purchases'),
    )
      .send({
        clientGeneratedId: randomUUID(),
        productName: 'Sunscreen',
        occurredAt: '2026-07-01T00:00:00.000Z',
        estimatedDurationDays: 30,
      })
      .expect(201);

    const schedules = await prisma.scheduledNotification.findMany({
      where: {
        userId,
        category: { in: ['routine_reminder', 'repurchase_reminder'] },
      },
      orderBy: { category: 'asc' },
    });
    expect(schedules).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ category: 'routine_reminder' }),
        expect.objectContaining({
          category: 'repurchase_reminder',
          referenceId: purchase.body.id,
          nextFireAt: new Date('2026-07-31T00:00:00.000Z'),
        }),
      ]),
    );
  });

  it('computes mood-vs-cycle insight on seeded data', async () => {
    const base = DateTime.fromISO('2026-01-01T00:00:00.000Z');
    for (const offset of [0, 28, 56]) {
      await withAuth(api().post('/api/v1/cycles/periods'))
        .send({
          clientGeneratedId: randomUUID(),
          startDate: base.plus({ days: offset }).toISODate(),
          endDate: base.plus({ days: offset + 4 }).toISODate(),
          flowIntensity: 'medium',
        })
        .expect(201);
    }

    for (let i = 0; i < 30; i += 1) {
      const day = base.plus({ days: i < 15 ? i : 56 + i });
      const score = i < 15 ? 5 : 2;
      await withAuth(api().post('/api/v1/mood/logs'))
        .send({
          clientGeneratedId: randomUUID(),
          occurredAt: day.toUTC().toISO(),
          score,
          tags: ['seeded'],
        })
        .expect(201);
    }

    const insights = await withAuth(api().get('/api/v1/insights')).expect(200);
    expect(insights.body.insights).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          type: 'mood_vs_cycle_phase',
          disclaimer: expect.stringContaining('not diagnoses'),
        }),
      ]),
    );

    const dashboard = await withAuth(api().get('/api/v1/dashboard')).expect(
      200,
    );
    const keys = dashboard.body.cards.map((card: { key: string }) => card.key);
    expect(keys).toEqual(
      expect.arrayContaining([
        'diet_today',
        'fitness_summary',
        'beauty_summary',
        'insights',
      ]),
    );
  });
});
