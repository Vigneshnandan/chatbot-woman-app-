import { InjectQueue } from '@nestjs/bullmq';
import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import type { Prisma, ScheduledNotificationStatus } from '@prisma/client';
import type { Queue } from 'bullmq';
import { PrismaService } from '../../../infra/prisma/prisma.service';
import { CategoryRegistryService } from '../categories/category-registry.service';
import { NOTIFICATIONS_QUEUE } from '../notifications.constants';
import { enqueueNotificationJob } from './enqueue-notification-job';
import { NextFireCalculatorService } from './next-fire-calculator.service';
import type {
  NotificationJobData,
  ScheduleParams,
} from './schedule-params.interface';
import { withTimeout } from './with-timeout';

/** See with-timeout.ts's doc comment for why this exists at all. */
const QUEUE_OP_TIMEOUT_MS = 3_000;

/**
 * The engine's internal, service-to-service API — `notificationsService
 * .schedule() / .cancel() / .rescheduleForUser()` — every other module calls
 * into this directly (in-process, monolith-style).
 *
 * Every public method here is fire-and-forget by contract: it NEVER throws.
 * A calling module's core write path (e.g. logging a period or a water
 * intake) must never fail because the notifications engine — or Redis, or a
 * malformed category — had a problem. Failures are logged and swallowed.
 */
@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    @InjectQueue(NOTIFICATIONS_QUEUE)
    private readonly queue: Queue<NotificationJobData>,
    private readonly prisma: PrismaService,
    private readonly categories: CategoryRegistryService,
    private readonly nextFire: NextFireCalculatorService,
  ) {}

  /** Upserts by (userId, category, referenceId) — calling this again for the same triple replaces the pending schedule. */
  async schedule(params: ScheduleParams): Promise<string | undefined> {
    try {
      return await this.doSchedule(params);
    } catch (err) {
      this.logger.error(
        `schedule() failed for user ${params.userId}, category "${params.category}": ${(err as Error).message}`,
      );
      return undefined;
    }
  }

  async cancel(scheduledNotificationId: string): Promise<void> {
    try {
      await withTimeout(
        this.queue.remove(scheduledNotificationId),
        QUEUE_OP_TIMEOUT_MS,
        `queue.remove(${scheduledNotificationId})`,
      );
      await this.prisma.scheduledNotification.updateMany({
        where: { id: scheduledNotificationId, status: 'pending' },
        data: { status: 'cancelled' satisfies ScheduledNotificationStatus },
      });
    } catch (err) {
      this.logger.error(
        `cancel(${scheduledNotificationId}) failed: ${(err as Error).message}`,
      );
    }
  }

  /** Recomputes every pending daily-recurrence schedule's nextFireAt against the user's CURRENT profile timezone. */
  async rescheduleForUser(userId: string): Promise<void> {
    try {
      const profile = await this.prisma.userProfile.findUniqueOrThrow({
        where: { userId },
      });
      const pending = await this.prisma.scheduledNotification.findMany({
        where: { userId, status: 'pending', recurrence: 'daily' },
      });

      for (const row of pending) {
        if (!row.scheduledLocalTime) {
          continue;
        }
        const nextFireAt = this.nextFire.nextDailyOccurrenceUtc(
          row.scheduledLocalTime,
          profile.timezone,
        );
        await this.prisma.scheduledNotification.update({
          where: { id: row.id },
          data: { nextFireAt, timezoneAtSchedule: profile.timezone },
        });
        await enqueueNotificationJob(this.queue, row.id, nextFireAt);
      }
    } catch (err) {
      this.logger.error(
        `rescheduleForUser(${userId}) failed: ${(err as Error).message}`,
      );
    }
  }

  private async doSchedule(params: ScheduleParams): Promise<string> {
    this.categories.getOrThrow(params.category);
    const referenceId = params.referenceId ?? '';

    const profile = await this.prisma.userProfile.findUniqueOrThrow({
      where: { userId: params.userId },
    });

    let nextFireAt: Date;
    let recurrence: 'once' | 'daily';
    let scheduledLocalTime: string | null = null;

    if (params.recurringLocalTime) {
      recurrence = 'daily';
      scheduledLocalTime = params.recurringLocalTime.time;
      nextFireAt = this.nextFire.nextDailyOccurrenceUtc(
        params.recurringLocalTime.time,
        params.recurringLocalTime.timezone,
      );
    } else if (params.fireAt) {
      recurrence = 'once';
      nextFireAt = params.fireAt;
    } else {
      throw new BadRequestException({
        code: 'INVALID_SCHEDULE_PARAMS',
        message: 'Either recurringLocalTime or fireAt must be provided.',
      });
    }

    const payload = params.payload as Prisma.InputJsonValue | undefined;
    const row = await this.prisma.scheduledNotification.upsert({
      where: {
        userId_category_referenceId: {
          userId: params.userId,
          category: params.category,
          referenceId,
        },
      },
      create: {
        userId: params.userId,
        category: params.category,
        referenceId,
        scheduledLocalTime,
        timezoneAtSchedule: profile.timezone,
        nextFireAt,
        recurrence,
        payload,
        status: 'pending',
      },
      update: {
        scheduledLocalTime,
        timezoneAtSchedule: profile.timezone,
        nextFireAt,
        recurrence,
        payload,
        status: 'pending',
      },
    });

    await enqueueNotificationJob(this.queue, row.id, nextFireAt);
    return row.id;
  }
}
