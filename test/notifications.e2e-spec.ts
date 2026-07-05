import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { DateTime } from 'luxon';
import { randomUUID } from 'node:crypto';
import request from 'supertest';

// Same real-Postgres/Redis setup as auth.e2e-spec.ts — BullMQ workers for
// the notifications queue run in-process, so this needs the real thing.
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
import { NotificationsService } from '../src/modules/notifications/scheduling/notifications.service';

jest.setTimeout(30_000);

/** Polls until `check()` returns truthy, or throws once `timeoutMs` elapses — used to await async BullMQ processing without a fixed sleep. */
async function waitUntil<T>(
  check: () => Promise<T | undefined | null | false>,
  timeoutMs = 8_000,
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

describe('Notifications engine (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let notifications: NotificationsService;
  let userId: string;
  let accessToken: string;

  const email = `e2e-notif-${randomUUID()}@example.com`;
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
    notifications = app.get(NotificationsService);

    const redis = app.get(RedisService);
    const throttleKeys = await redis.connection.keys(
      `${LOGIN_THROTTLE_PREFIX}:*`,
    );
    if (throttleKeys.length > 0) {
      await redis.connection.del(...throttleKeys);
    }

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
  // supertest's `.set()` must chain off an actual method call (`.get()`,
  // `.post()`, ...); it doesn't exist on the bare agent.
  const withAuth = <T extends request.Test>(req: T): T =>
    req.set('Authorization', `Bearer ${accessToken}`) as T;

  /** A quiet-hours window guaranteed to exclude "now" (Asia/Kolkata), so tests
   * that need a genuine delivery aren't at the mercy of when the suite runs. */
  function quietHoursExcludingNow(): {
    quietHoursStart: string;
    quietHoursEnd: string;
  } {
    const nowIst = DateTime.now().setZone('Asia/Kolkata');
    return {
      quietHoursStart: nowIst.plus({ hours: 3 }).toFormat('HH:mm'),
      quietHoursEnd: nowIst.plus({ hours: 4 }).toFormat('HH:mm'),
    };
  }

  describe('preferences', () => {
    it('lists every registered category with sensible defaults', async () => {
      const res = await withAuth(
        api().get('/api/v1/notifications/preferences'),
      ).expect(200);

      const keys = res.body.map((p: { category: string }) => p.category);
      expect(keys).toEqual(
        expect.arrayContaining([
          'water_reminder',
          'period_approaching',
          'ovulation_window',
          'journal_reminder',
          'routine_reminder',
          'repurchase_reminder',
          'custom_event_reminder',
        ]),
      );
      const water = res.body.find(
        (p: { category: string }) => p.category === 'water_reminder',
      );
      expect(water).toMatchObject({
        enabled: true,
        quietHoursStart: '22:00',
        quietHoursEnd: '07:00',
      });
    });

    it("updates and persists one category's preference", async () => {
      await withAuth(api().patch('/api/v1/notifications/preferences'))
        .send({ category: 'routine_reminder', enabled: false })
        .expect(200);

      const res = await withAuth(
        api().get('/api/v1/notifications/preferences'),
      ).expect(200);
      const routine = res.body.find(
        (p: { category: string }) => p.category === 'routine_reminder',
      );
      expect(routine.enabled).toBe(false);
    });

    it('rejects an unregistered category', async () => {
      await withAuth(api().patch('/api/v1/notifications/preferences'))
        .send({ category: 'not_a_real_category' })
        .expect(404);
    });
  });

  describe('device & subscription registration', () => {
    it('registers an FCM device token idempotently', async () => {
      const fcmToken = `fcm-${randomUUID()}`;
      await withAuth(api().post('/api/v1/notifications/devices'))
        .send({ fcmToken })
        .expect(204);
      // Re-registering the same token is a no-op update, not a duplicate.
      await withAuth(api().post('/api/v1/notifications/devices'))
        .send({ fcmToken })
        .expect(204);

      const count = await prisma.deviceToken.count({
        where: { userId, fcmToken },
      });
      expect(count).toBe(1);
    });

    it('registers a Web Push subscription', async () => {
      await withAuth(api().post('/api/v1/notifications/subscriptions'))
        .send({
          endpoint: `https://push.example.com/${randomUUID()}`,
          keys: { p256dh: 'p256dh-key', auth: 'auth-key' },
        })
        .expect(204);

      const count = await prisma.pushSubscription.count({ where: { userId } });
      expect(count).toBeGreaterThan(0);
    });
  });

  describe('scheduling, delivery, and quiet hours', () => {
    it('fires a demo water reminder at the scheduled UTC instant and logs delivery to every registered device', async () => {
      // Quiet hours must not interfere with proving a genuine delivery —
      // push them well away from "now" regardless of when this suite runs.
      await withAuth(api().patch('/api/v1/notifications/preferences'))
        .send({ category: 'water_reminder', ...quietHoursExcludingNow() })
        .expect(200);

      // The account's profile timezone is Asia/Kolkata (set at signup) —
      // this is the literal "demo water reminder ... in Asia/Kolkata" from
      // the acceptance criteria; `fireAt` here is an absolute UTC instant
      // (see next-fire-calculator.service.spec.ts for the HH:mm+timezone ->
      // UTC math this same processor pipeline relies on for recurring
      // schedules — proven separately there for determinism).
      const scheduledId = await notifications.schedule({
        userId,
        category: 'water_reminder',
        fireAt: new Date(Date.now() + 1_500),
      });
      expect(scheduledId).toBeTruthy();

      const logs = await waitUntil(async () => {
        const rows = await prisma.notificationDeliveryLog.findMany({
          where: { scheduledNotificationId: scheduledId! },
        });
        return rows.length >= 2 ? rows : undefined;
      });

      const channels = logs.map((l) => l.channel).sort();
      expect(channels).toEqual(['fcm', 'web_push']);
      for (const log of logs) {
        expect(log.status).toBe('delivered');
        expect(log.deliveredAt).toBeTruthy();
      }

      // One-off (fireAt): the schedule itself is now terminal.
      const row = await waitUntil(async () => {
        const r = await prisma.scheduledNotification.findUnique({
          where: { id: scheduledId! },
        });
        return r?.status === 'sent' ? r : undefined;
      });
      expect(row.status).toBe('sent');
    });

    it('suppresses delivery when the fire time falls inside quiet hours', async () => {
      // A window guaranteed to contain "now" regardless of when the suite
      // runs: now-1h to now+1h, in the account's Asia/Kolkata profile timezone.
      const nowIst = DateTime.now().setZone('Asia/Kolkata');
      const quietHoursStart = nowIst.minus({ hours: 1 }).toFormat('HH:mm');
      const quietHoursEnd = nowIst.plus({ hours: 1 }).toFormat('HH:mm');

      await withAuth(api().patch('/api/v1/notifications/preferences'))
        .send({
          category: 'period_approaching',
          quietHoursStart,
          quietHoursEnd,
          quietHoursPolicy: 'suppress',
        })
        .expect(200);

      const scheduledId = await notifications.schedule({
        userId,
        category: 'period_approaching',
        fireAt: new Date(Date.now() + 1_500),
      });

      const suppressed = await waitUntil(async () => {
        const rows = await prisma.notificationDeliveryLog.findMany({
          where: { scheduledNotificationId: scheduledId! },
        });
        return rows.length > 0 ? rows : undefined;
      });

      expect(suppressed).toHaveLength(1);
      expect(suppressed[0]).toMatchObject({
        status: 'suppressed_quiet_hours',
        channel: null,
      });
      // No "delivered"/"failed" entries — quiet hours genuinely blocked it.
      const delivered = suppressed.filter((l) => l.status === 'delivered');
      expect(delivered).toHaveLength(0);
    });

    it('respects a disabled category: no delivery is attempted or logged', async () => {
      // routine_reminder was disabled by the earlier preferences test; also
      // push its quiet hours away from "now" so an empty result unambiguously
      // proves the disabled-preference path, not a quiet-hours coincidence.
      await withAuth(api().patch('/api/v1/notifications/preferences'))
        .send({ category: 'routine_reminder', ...quietHoursExcludingNow() })
        .expect(200);

      const scheduledId = await notifications.schedule({
        userId,
        category: 'routine_reminder',
        fireAt: new Date(Date.now() + 1_500),
      });

      // Wait for the schedule to reach its terminal state (proves the job
      // fired and was processed), then assert no delivery log was written.
      await waitUntil(async () => {
        const row = await prisma.scheduledNotification.findUnique({
          where: { id: scheduledId! },
        });
        return row?.status === 'sent' ? row : undefined;
      });

      const logs = await prisma.notificationDeliveryLog.findMany({
        where: { scheduledNotificationId: scheduledId! },
      });
      expect(logs).toHaveLength(0);
    });

    it('re-scheduling the same (user, category, referenceId) replaces the pending job, not duplicates it', async () => {
      const first = await notifications.schedule({
        userId,
        category: 'custom_event_reminder',
        referenceId: 'event-123',
        fireAt: new Date(Date.now() + 60_000),
      });
      const second = await notifications.schedule({
        userId,
        category: 'custom_event_reminder',
        referenceId: 'event-123',
        fireAt: new Date(Date.now() + 120_000),
      });

      expect(second).toBe(first);
      const count = await prisma.scheduledNotification.count({
        where: {
          userId,
          category: 'custom_event_reminder',
          referenceId: 'event-123',
        },
      });
      expect(count).toBe(1);

      await notifications.cancel(first!);
    });
  });

  describe('delivery-log opened events', () => {
    it("reports opened idempotently for the owning user, and hides other users' entries as 404", async () => {
      const scheduledId = await notifications.schedule({
        userId,
        category: 'journal_reminder',
        fireAt: new Date(Date.now() + 1_500),
      });
      const [log] = await waitUntil(async () => {
        const rows = await prisma.notificationDeliveryLog.findMany({
          where: { scheduledNotificationId: scheduledId! },
        });
        return rows.length > 0 ? rows : undefined;
      });

      await withAuth(
        api().post(`/api/v1/notifications/delivery-log/${log.id}/opened`),
      ).expect(204);
      // Idempotent: reporting again doesn't error or double-set openedAt.
      await withAuth(
        api().post(`/api/v1/notifications/delivery-log/${log.id}/opened`),
      ).expect(204);
      const opened = await prisma.notificationDeliveryLog.findUnique({
        where: { id: log.id },
      });
      expect(opened?.openedAt).toBeTruthy();

      // A random, never-issued id: 404.
      await withAuth(
        api().post(`/api/v1/notifications/delivery-log/${randomUUID()}/opened`),
      ).expect(404);

      // Another user's real delivery log entry: also 404 — not 403 — so a
      // client can't distinguish "not yours" from "doesn't exist" and
      // enumerate valid ids belonging to other accounts.
      const otherEmail = `e2e-notif-other-${randomUUID()}@example.com`;
      const otherSignup = await api()
        .post('/api/v1/auth/signup')
        .send({ email: otherEmail, password, timezone: 'UTC' })
        .expect(201);
      await request(app.getHttpServer())
        .post(`/api/v1/notifications/delivery-log/${log.id}/opened`)
        .set('Authorization', `Bearer ${otherSignup.body.accessToken}`)
        .expect(404);

      await prisma.user.deleteMany({ where: { email: otherEmail } });
    });
  });
});
