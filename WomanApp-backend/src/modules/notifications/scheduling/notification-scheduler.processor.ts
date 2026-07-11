import { InjectQueue, Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import type { ScheduledNotification } from '@prisma/client';
import type { Job, Queue } from 'bullmq';
import { PrismaService } from '../../../infra/prisma/prisma.service';
import { CategoryRegistryService } from '../categories/category-registry.service';
import { DeliveryService } from '../delivery/delivery.service';
import { NOTIFICATIONS_QUEUE } from '../notifications.constants';
import { PreferencesService } from '../preferences/preferences.service';
import { enqueueNotificationJob } from './enqueue-notification-job';
import { NextFireCalculatorService } from './next-fire-calculator.service';
import type { NotificationJobData } from './schedule-params.interface';

/**
 * Fires when a scheduled notification's delay elapses. Every check here is
 * re-evaluated fresh against current state (preferences, profile timezone) —
 * nothing about the outcome is decided at schedule time, only the instant
 * the job runs.
 *
 * BullMQ's own retry (`attempts`/`backoff`, set on the job) is reserved for
 * infrastructure hiccups — this handler throwing (e.g. the DB being
 * unreachable). An individual channel's delivery failure (say, an invalid
 * FCM token) is caught, logged, and never triggers a BullMQ-level retry —
 * retrying delivery to a dead token doesn't help. A job that exhausts its
 * BullMQ attempts lands in the queue's failed set, which — kept via
 * `removeOnFail: false` — serves as this engine's dead-letter queue.
 */
@Processor(NOTIFICATIONS_QUEUE)
export class NotificationSchedulerProcessor extends WorkerHost {
  private readonly logger = new Logger(NotificationSchedulerProcessor.name);

  constructor(
    @InjectQueue(NOTIFICATIONS_QUEUE)
    private readonly queue: Queue<NotificationJobData>,
    private readonly prisma: PrismaService,
    private readonly categories: CategoryRegistryService,
    private readonly preferences: PreferencesService,
    private readonly delivery: DeliveryService,
    private readonly nextFire: NextFireCalculatorService,
  ) {
    super();
  }

  async process(job: Job<NotificationJobData>): Promise<void> {
    const row = await this.prisma.scheduledNotification.findUnique({
      where: { id: job.data.scheduledNotificationId },
    });
    // Already cancelled, or won a race with queue.remove() — nothing to do.
    if (!row || row.status !== 'pending') {
      this.logger.debug(
        `Skipping fire for ${job.data.scheduledNotificationId}: ${row ? `status=${row.status}` : 'not found'}.`,
      );
      return;
    }
    this.logger.debug(
      `Firing ${row.category} for user ${row.userId} (schedule ${row.id}).`,
    );

    const profile = await this.prisma.userProfile.findUnique({
      where: { userId: row.userId },
    });
    // The account may have been deleted between scheduling and firing.
    if (!profile) {
      await this.markTerminal(row, 'cancelled');
      return;
    }

    const pref = await this.preferences.getEffective(row.userId, row.category);
    const now = new Date();

    if (!pref.enabled) {
      // Preference toggle respected: the schedule keeps ticking (so
      // re-enabling later resumes reminders without re-scheduling), but no
      // delivery is attempted and nothing is logged.
      await this.advanceOrComplete(row, profile.timezone);
      return;
    }

    const inQuietHours = this.nextFire.isWithinQuietHours(
      now,
      profile.timezone,
      pref.quietHoursStart,
      pref.quietHoursEnd,
    );

    if (inQuietHours) {
      await this.delivery.logSuppressed({
        userId: row.userId,
        category: row.category,
        scheduledNotificationId: row.id,
      });

      if (pref.quietHoursPolicy === 'defer') {
        const deferredTo = this.nextFire.nextQuietHoursEndUtc(
          profile.timezone,
          pref.quietHoursEnd,
          now,
        );
        await this.prisma.scheduledNotification.update({
          where: { id: row.id },
          data: { nextFireAt: deferredTo },
        });
        await enqueueNotificationJob(this.queue, row.id, deferredTo);
        return;
      }

      // Suppressed (not deferred): this firing is done; move on to the next
      // regular occurrence (or terminate, for a one-off).
      await this.advanceOrComplete(row, profile.timezone);
      return;
    }

    const def = this.categories.getOrThrow(row.category);
    const payload = (row.payload as Record<string, unknown> | null) ?? {};
    await this.delivery.deliverToUser({
      userId: row.userId,
      category: row.category,
      scheduledNotificationId: row.id,
      message: {
        title: typeof payload.title === 'string' ? payload.title : def.label,
        body:
          typeof payload.body === 'string'
            ? payload.body
            : 'You have a new notification.',
        data: { category: row.category, scheduledNotificationId: row.id },
      },
    });

    await this.advanceOrComplete(row, profile.timezone);
  }

  /** Daily recurrence: schedule tomorrow's occurrence. One-off: mark terminal. */
  private async advanceOrComplete(
    row: ScheduledNotification,
    currentTimezone: string,
  ): Promise<void> {
    if (row.recurrence === 'daily' && row.scheduledLocalTime) {
      const nextFireAt = this.nextFire.nextDailyOccurrenceUtc(
        row.scheduledLocalTime,
        currentTimezone,
      );
      await this.prisma.scheduledNotification.update({
        where: { id: row.id },
        data: { nextFireAt, timezoneAtSchedule: currentTimezone },
      });
      await enqueueNotificationJob(this.queue, row.id, nextFireAt);
      return;
    }

    await this.markTerminal(row, 'sent');
  }

  private async markTerminal(
    row: ScheduledNotification,
    status: 'sent' | 'cancelled',
  ): Promise<void> {
    await this.prisma.scheduledNotification.updateMany({
      where: { id: row.id, status: 'pending' },
      data: { status },
    });
  }
}
