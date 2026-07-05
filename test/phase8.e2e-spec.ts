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

describe('Phase 8 modules (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  const email = `e2e-phase8-${randomUUID()}@example.com`;
  const password = 'Str0ng!Passw0rd';
  const timezone = 'America/New_York';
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

  it('expands recurring events across a DST boundary and includes read-only cycle predictions', async () => {
    const recurringStart = DateTime.fromISO('2026-10-31T13:00:00.000Z');

    await withAuth(api().post('/api/v1/calendar/events'))
      .send({
        clientGeneratedId: randomUUID(),
        title: 'Therapy',
        description: 'Weekly check-in',
        startAt: recurringStart.toISO(),
        endAt: recurringStart.plus({ hours: 1 }).toISO(),
        recurrenceRule: 'FREQ=DAILY;COUNT=3',
        reminderOffsetsMinutes: [30],
      })
      .expect(201);

    await withAuth(api().put('/api/v1/calendar/notes/2026-11-01'))
      .send({ note: 'Energy was lower today.' })
      .expect(200);

    const today = DateTime.now().setZone(timezone).startOf('day');
    const latestStart = today.minus({ days: 4 });
    for (const start of [
      latestStart.minus({ days: 56 }),
      latestStart.minus({ days: 28 }),
      latestStart,
    ]) {
      await withAuth(api().post('/api/v1/cycles/periods'))
        .send({
          clientGeneratedId: randomUUID(),
          startDate: start.toISODate(),
          endDate: start.plus({ days: 4 }).toISODate(),
          flowIntensity: 'medium',
        })
        .expect(201);
    }

    const range = await withAuth(
      api().get('/api/v1/calendar').query({
        from: '2026-10-31T00:00:00.000Z',
        to: '2026-11-03T00:00:00.000Z',
      }),
    ).expect(200);

    const recurring = range.body.events.filter(
      (event: { title: string; readonly: boolean }) =>
        event.title === 'Therapy' && event.readonly === false,
    );
    expect(recurring).toHaveLength(3);
    expect(range.body.notes).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          localDate: '2026-11-01',
          note: 'Energy was lower today.',
        }),
      ]),
    );

    const predictionRangeStart = today.plus({ days: 8 }).toUTC();
    const predictionRangeEnd = today.plus({ days: 30 }).toUTC();
    const predictions = await withAuth(
      api().get('/api/v1/calendar').query({
        from: predictionRangeStart.toISO(),
        to: predictionRangeEnd.toISO(),
      }),
    ).expect(200);
    expect(
      predictions.body.events.some(
        (event: { source: string; readonly: boolean; type: string }) =>
          event.source === 'cycle_prediction' &&
          event.readonly === true &&
          event.type === 'predicted_period',
      ),
    ).toBe(true);
    expect(
      await prisma.calendarEvent.count({
        where: { userId, title: 'Predicted period' },
      }),
    ).toBe(0);
  });

  it('requires a journal unlock token for every entry operation (read AND write) and supports full-text search', async () => {
    await withAuth(api().post('/api/v1/journal/lock'))
      .send({ pin: '493827' })
      .expect(204);

    // Every entry-touching operation — including create — requires the
    // unlock token, not just reads: a stolen/leaked JWT alone must not be
    // enough to create, read, modify, or destroy private journal content.
    await withAuth(api().post('/api/v1/journal/entries'))
      .send({
        clientGeneratedId: randomUUID(),
        entryType: 'freeform',
        occurredAt: '2026-07-06T20:30:00.000Z',
        content: 'Felt steady after an evening walk.',
      })
      .expect(401);

    const unlock = await withAuth(api().post('/api/v1/journal/unlock'))
      .send({ pin: '493827' })
      .expect(201);
    const unlockToken = unlock.body.unlockToken;

    const entry = await withAuth(api().post('/api/v1/journal/entries'))
      .set('x-journal-unlock-token', unlockToken)
      .send({
        clientGeneratedId: randomUUID(),
        entryType: 'freeform',
        occurredAt: '2026-07-06T20:30:00.000Z',
        content: 'Felt steady after an evening walk.',
        moodTag: 'calm',
        photoKey: '/local/journal/photo-1.jpg',
      })
      .expect(201);

    await withAuth(api().get('/api/v1/journal/entries')).expect(401);

    const entries = await withAuth(api().get('/api/v1/journal/entries'))
      .set('x-journal-unlock-token', unlockToken)
      .expect(200);
    expect(entries.body).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: entry.body.id,
          photoKey: 'local/journal/photo-1.jpg',
        }),
      ]),
    );

    const search = await withAuth(api().get('/api/v1/journal/search'))
      .set('x-journal-unlock-token', unlockToken)
      .query({ q: 'evening walk' })
      .expect(200);
    expect(search.body[0]).toMatchObject({ id: entry.body.id });

    // Update and delete are equally protected.
    await withAuth(api().patch(`/api/v1/journal/entries/${entry.body.id}`))
      .send({ content: 'Updated content.' })
      .expect(401);
    await withAuth(api().patch(`/api/v1/journal/entries/${entry.body.id}`))
      .set('x-journal-unlock-token', unlockToken)
      .send({ content: 'Updated content.' })
      .expect(200);

    await withAuth(
      api().delete(`/api/v1/journal/entries/${entry.body.id}`),
    ).expect(401);
    await withAuth(api().delete(`/api/v1/journal/entries/${entry.body.id}`))
      .set('x-journal-unlock-token', unlockToken)
      .expect(204);
  });

  it('logs mood and sleep and returns chart-ready histories/dashboard cards', async () => {
    const day = DateTime.fromISO('2026-07-06T00:00:00.000Z');

    await withAuth(api().post('/api/v1/mood/logs'))
      .send({
        clientGeneratedId: randomUUID(),
        occurredAt: day.plus({ hours: 9 }).toISO(),
        score: 4,
        emoji: '🙂',
        tags: ['focused'],
      })
      .expect(201);
    await withAuth(api().post('/api/v1/mood/logs'))
      .send({
        clientGeneratedId: randomUUID(),
        occurredAt: day.plus({ hours: 18 }).toISO(),
        score: 2,
        tags: ['tired'],
      })
      .expect(201);

    const bedtime = DateTime.fromISO('2026-07-06T02:30:00.000Z');
    const wakeTime = DateTime.fromISO('2026-07-06T10:45:00.000Z');
    const sleep = await withAuth(api().post('/api/v1/sleep/logs'))
      .send({
        clientGeneratedId: randomUUID(),
        bedtime: bedtime.toISO(),
        wakeTime: wakeTime.toISO(),
        quality: 5,
      })
      .expect(201);
    expect(sleep.body.durationMinutes).toBe(495);

    const moodHistory = await withAuth(
      api().get('/api/v1/mood/history').query({
        from: '2026-07-06T00:00:00.000Z',
        to: '2026-07-07T00:00:00.000Z',
      }),
    ).expect(200);
    expect(moodHistory.body.series).toEqual([
      { date: '2026-07-06', averageScore: 3, entries: 2 },
    ]);

    const sleepHistory = await withAuth(
      api().get('/api/v1/sleep/history').query({
        from: '2026-07-06T00:00:00.000Z',
        to: '2026-07-07T00:00:00.000Z',
      }),
    ).expect(200);
    expect(sleepHistory.body.series[0]).toMatchObject({
      date: '2026-07-05',
      durationMinutes: 495,
      quality: 5,
    });

    const dashboard = await withAuth(api().get('/api/v1/dashboard')).expect(
      200,
    );
    const keys = dashboard.body.cards.map((card: { key: string }) => card.key);
    expect(keys).toEqual(
      expect.arrayContaining(['mood_today', 'sleep_last_night']),
    );
  });
});
