import { INestApplication, ValidationPipe } from '@nestjs/common';
import { getQueueToken } from '@nestjs/bullmq';
import { Test, TestingModule } from '@nestjs/testing';
import type { Queue } from 'bullmq';
import { randomUUID } from 'node:crypto';
import request from 'supertest';

// Same real-Postgres/Redis setup as the other integration-style e2e specs —
// the account-purge BullMQ worker runs in-process.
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
import type { AccountPurgeJobData } from '../src/modules/users/processors/account-purge.processor';

jest.setTimeout(30_000);

async function waitUntil<T>(
  check: () => Promise<T | undefined | null | false>,
  timeoutMs = 10_000,
  intervalMs = 200,
): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const result = await check();
    if (result) {
      return result;
    }
    if (Date.now() > deadline) {
      throw new Error(`waitUntil() timed out after ${timeoutMs}ms`);
    }
    await new Promise((resolve) => setTimeout(resolve, intervalMs));
  }
}

/**
 * Proves the Phase 10 acceptance criterion: "a deleted user's data is gone."
 *
 * Seeds one row per module directly via Prisma (this test's concern is the
 * purge mechanism, not each module's own write endpoint — those are already
 * covered by their own e2e suites), requests deletion through the real
 * `DELETE /users/me` HTTP endpoint (so the soft-delete + session-revocation
 * path is exercised too), then promotes the resulting delayed BullMQ job so
 * the real `AccountPurgeProcessor` runs immediately instead of waiting the
 * full 30-day SLA — this is still the actual production processor, not a
 * stand-in.
 */
describe('Account deletion — full purge (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let purgeQueue: Queue<AccountPurgeJobData>;

  const email = `e2e-purge-${randomUUID()}@example.com`;
  const password = 'Str0ng!Passw0rd';
  let userId: string;
  let accessToken: string;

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
    purgeQueue = app.get(getQueueToken('account-purge'));

    const redis = app.get(RedisService);
    const throttleKeys = await redis.connection.keys(
      `${LOGIN_THROTTLE_PREFIX}:*`,
    );
    if (throttleKeys.length > 0) {
      await redis.connection.del(...throttleKeys);
    }

    const signup = await request(app.getHttpServer())
      .post('/api/v1/auth/signup')
      .send({ email, password, timezone: 'UTC' })
      .expect(201);
    accessToken = signup.body.accessToken;

    const me = await request(app.getHttpServer())
      .get('/api/v1/users/me')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);
    userId = me.body.id;
  });

  afterAll(async () => {
    // Best-effort: the user should already be gone by the time this runs.
    await prisma.user.deleteMany({ where: { email } });
    await app?.close();
  });

  it('GET /users/me/export covers every module, and gates journal on the real unlock token', async () => {
    await prisma.periodLog.create({
      data: {
        userId,
        clientGeneratedId: randomUUID(),
        occurredAt: new Date(),
        flowIntensity: 'light',
      },
    });
    await prisma.waterLog.create({
      data: {
        userId,
        clientGeneratedId: randomUUID(),
        occurredAt: new Date(),
        amountMl: 300,
      },
    });

    // Set a real PIN through the actual journal-lock endpoint (not a raw
    // Prisma insert) so the unlock flow below is genuine, not simulated.
    await request(app.getHttpServer())
      .post('/api/v1/journal/lock')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ pin: '246810' })
      .expect(204);
    await prisma.journalEntry.create({
      data: {
        userId,
        clientGeneratedId: randomUUID(),
        occurredAt: new Date(),
        entryType: 'freeform',
        content: 'A private thought that should stay behind the lock.',
      },
    });

    // No unlock token: every non-journal section is still present and
    // populated; journal is present but explicitly excluded.
    const withoutUnlock = await request(app.getHttpServer())
      .get('/api/v1/users/me/export')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);
    expect(withoutUnlock.body.data.account.user.email).toBe(email);
    expect(withoutUnlock.body.data.cycles.periods.length).toBeGreaterThan(0);
    expect(withoutUnlock.body.data.water.logs.length).toBeGreaterThan(0);
    expect(withoutUnlock.body.data.journal).toMatchObject({ excluded: true });

    // Chatbot export exists and is shaped correctly.
    expect(withoutUnlock.body.data.chatbot).toBeDefined();
    expect(Array.isArray(withoutUnlock.body.data.chatbot.conversations)).toBe(true);

    // With a valid unlock token: journal content is included.
    const unlock = await request(app.getHttpServer())
      .post('/api/v1/journal/unlock')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ pin: '246810' })
      .expect(201);
    const withUnlock = await request(app.getHttpServer())
      .get('/api/v1/users/me/export')
      .set('Authorization', `Bearer ${accessToken}`)
      .set('x-journal-unlock-token', unlock.body.unlockToken)
      .expect(200);
    expect(withUnlock.body.data.journal.entries.length).toBeGreaterThan(0);
    expect(withUnlock.body.data.journal.entries[0].content).toContain(
      'private thought',
    );
  });

  it('purges every table for the user across every module', async () => {
    const clientGeneratedId = () => randomUUID();
    const now = new Date();

    // Seed one row per user-owned table directly (bypassing each module's
    // own write endpoint — see file doc comment for why).
    await prisma.periodLog.create({
      data: {
        userId,
        clientGeneratedId: clientGeneratedId(),
        occurredAt: now,
        flowIntensity: 'medium',
      },
    });
    await prisma.symptomLog.create({
      data: {
        userId,
        clientGeneratedId: clientGeneratedId(),
        occurredAt: now,
        tags: ['cramps'],
      },
    });
    await prisma.waterLog.create({
      data: {
        userId,
        clientGeneratedId: clientGeneratedId(),
        occurredAt: now,
        amountMl: 250,
      },
    });
    await prisma.moodLog.create({
      data: {
        userId,
        clientGeneratedId: clientGeneratedId(),
        occurredAt: now,
        score: 4,
      },
    });
    await prisma.sleepLog.create({
      data: {
        userId,
        clientGeneratedId: clientGeneratedId(),
        occurredAt: now,
        bedtime: now,
        wakeTime: new Date(now.getTime() + 8 * 3_600_000),
        quality: 4,
      },
    });
    await prisma.mealLog.create({
      data: {
        userId,
        clientGeneratedId: clientGeneratedId(),
        occurredAt: now,
        mealName: 'Oatmeal',
        calories: 300,
        mealType: 'breakfast',
      },
    });
    await prisma.weightLog.create({
      data: {
        userId,
        clientGeneratedId: clientGeneratedId(),
        occurredAt: now,
        weightKg: 60,
      },
    });
    await prisma.exerciseLog.create({
      data: {
        userId,
        clientGeneratedId: clientGeneratedId(),
        occurredAt: now,
        type: 'running',
        durationMinutes: 30,
        intensity: 'medium',
      },
    });
    await prisma.stepLog.create({
      data: {
        userId,
        clientGeneratedId: clientGeneratedId(),
        occurredAt: now,
        steps: 5000,
      },
    });
    const routine = await prisma.beautyRoutine.create({
      data: {
        userId,
        clientGeneratedId: clientGeneratedId(),
        name: 'Morning routine',
        category: 'skincare',
      },
    });
    await prisma.routineStep.create({
      data: {
        userId,
        clientGeneratedId: clientGeneratedId(),
        routineId: routine.id,
        stepOrder: 1,
        title: 'Cleanse',
      },
    });
    await prisma.routineCompletion.create({
      data: {
        userId,
        clientGeneratedId: clientGeneratedId(),
        routineId: routine.id,
        occurredAt: now,
      },
    });
    await prisma.productPurchase.create({
      data: {
        userId,
        clientGeneratedId: clientGeneratedId(),
        productName: 'Cleanser',
        occurredAt: now,
        estimatedDurationDays: 30,
      },
    });
    await prisma.calendarEvent.create({
      data: {
        userId,
        clientGeneratedId: clientGeneratedId(),
        title: 'Appointment',
        startAt: now,
      },
    });
    await prisma.calendarDailyNote.create({
      data: { userId, localDate: now, note: 'Felt good today.' },
    });
    await prisma.journalEntry.create({
      data: {
        userId,
        clientGeneratedId: clientGeneratedId(),
        occurredAt: now,
        entryType: 'freeform',
        content: 'A private thought.',
        photoKey: 'does-not-exist-on-disk.jpg',
      },
    });
    // journal_locks already has a row for this user (created via the real
    // POST /journal/lock endpoint in the preceding export test) — userId is
    // its primary key, so a second create() here would violate that.
    await prisma.insight.create({
      data: {
        userId,
        type: 'mood_vs_cycle_phase',
        statement: 'Test insight.',
        evidenceWindow: '3 cycles',
        disclaimer: 'Not a diagnosis.',
      },
    });
    await prisma.deviceToken.create({
      data: { userId, fcmToken: `fcm-${randomUUID()}` },
    });
    await prisma.pushSubscription.create({
      data: {
        userId,
        endpoint: `https://push.example.com/${randomUUID()}`,
        p256dh: 'key',
        auth: 'auth',
      },
    });
    await prisma.notificationPreference.create({
      data: { userId, category: 'water_reminder' },
    });
    await prisma.auditLog.create({
      data: { userId, action: 'login' },
    });

    const chatConversation = await prisma.chatConversation.create({
      data: { userId },
    });
    await prisma.chatMessage.create({
      data: {
        conversationId: chatConversation.id,
        role: 'user',
        content: 'Hello',
      },
    });
    await prisma.chatMessage.create({
      data: {
        conversationId: chatConversation.id,
        role: 'assistant',
        content: 'Hi! How can I help?',
      },
    });

    // Sanity check: every seeded table actually has a row before deletion,
    // so the post-purge assertions below prove something real was removed.
    const tableCountsBefore = await Promise.all([
      prisma.periodLog.count({ where: { userId } }),
      prisma.symptomLog.count({ where: { userId } }),
      prisma.waterLog.count({ where: { userId } }),
      prisma.moodLog.count({ where: { userId } }),
      prisma.sleepLog.count({ where: { userId } }),
      prisma.mealLog.count({ where: { userId } }),
      prisma.weightLog.count({ where: { userId } }),
      prisma.exerciseLog.count({ where: { userId } }),
      prisma.stepLog.count({ where: { userId } }),
      prisma.beautyRoutine.count({ where: { userId } }),
      prisma.routineStep.count({ where: { userId } }),
      prisma.routineCompletion.count({ where: { userId } }),
      prisma.productPurchase.count({ where: { userId } }),
      prisma.calendarEvent.count({ where: { userId } }),
      prisma.calendarDailyNote.count({ where: { userId } }),
      prisma.journalEntry.count({ where: { userId } }),
      prisma.journalLock.count({ where: { userId } }),
      prisma.insight.count({ where: { userId } }),
      prisma.deviceToken.count({ where: { userId } }),
      prisma.pushSubscription.count({ where: { userId } }),
      prisma.notificationPreference.count({ where: { userId } }),
      prisma.auditLog.count({ where: { userId } }),
      prisma.refreshToken.count({ where: { userId } }),
      prisma.userProfile.count({ where: { userId } }),
      prisma.chatConversation.count({ where: { userId } }),
      prisma.chatMessage.count({ where: { conversation: { userId } } }),
    ]);
    expect(tableCountsBefore.every((count) => count > 0)).toBe(true);

    // Request deletion through the real endpoint (soft-delete + session
    // revocation + the real 30-day-delayed purge job)...
    await request(app.getHttpServer())
      .delete('/api/v1/users/me')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(202);

    const deletedUser = await prisma.user.findUnique({ where: { id: userId } });
    expect(deletedUser?.status).toBe('pending_deletion');

    // ...then promote the real delayed job so the real processor runs now,
    // instead of waiting the full SLA in a test.
    const job = await purgeQueue.getJob(`purge-${userId}`);
    expect(job).toBeTruthy();
    await job!.promote();

    await waitUntil(async () => {
      const user = await prisma.user.findUnique({ where: { id: userId } });
      return user === null ? true : undefined;
    });

    // Every seeded row, across every module, is gone — a true hard purge via
    // cascading FKs, not a partial or soft anonymization pass.
    const tableCountsAfter = await Promise.all([
      prisma.periodLog.count({ where: { userId } }),
      prisma.symptomLog.count({ where: { userId } }),
      prisma.waterLog.count({ where: { userId } }),
      prisma.moodLog.count({ where: { userId } }),
      prisma.sleepLog.count({ where: { userId } }),
      prisma.mealLog.count({ where: { userId } }),
      prisma.weightLog.count({ where: { userId } }),
      prisma.exerciseLog.count({ where: { userId } }),
      prisma.stepLog.count({ where: { userId } }),
      prisma.beautyRoutine.count({ where: { userId } }),
      prisma.routineStep.count({ where: { userId } }),
      prisma.routineCompletion.count({ where: { userId } }),
      prisma.productPurchase.count({ where: { userId } }),
      prisma.calendarEvent.count({ where: { userId } }),
      prisma.calendarDailyNote.count({ where: { userId } }),
      prisma.journalEntry.count({ where: { userId } }),
      prisma.journalLock.count({ where: { userId } }),
      prisma.insight.count({ where: { userId } }),
      prisma.deviceToken.count({ where: { userId } }),
      prisma.pushSubscription.count({ where: { userId } }),
      prisma.notificationPreference.count({ where: { userId } }),
      prisma.auditLog.count({ where: { userId } }),
      prisma.refreshToken.count({ where: { userId } }),
      prisma.userProfile.count({ where: { userId } }),
      prisma.chatConversation.count({ where: { userId } }),
      prisma.chatMessage.count({ where: { conversation: { userId } } }),
    ]);
    expect(tableCountsAfter.every((count) => count === 0)).toBe(true);

    // And the account itself, and login with its former credentials.
    expect(await prisma.user.findUnique({ where: { id: userId } })).toBeNull();
    await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email, password })
      .expect(401);
  });
});
