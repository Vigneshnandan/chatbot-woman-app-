import type { Queue } from 'bullmq';
import type { NotificationJobData } from './schedule-params.interface';

const JOB_ATTEMPTS = 3;
const JOB_BACKOFF_MS = 2_000;

/**
 * Idempotent (re-)enqueue: clears any existing BullMQ job for this schedule
 * before adding the new delay. Shared by {@link NotificationsService}
 * (initial scheduling, cancellation-then-reschedule) and
 * {@link NotificationSchedulerProcessor} (recurrence advancement, quiet-hours
 * deferral) so the job-options contract can't drift between the two call sites.
 */
export async function enqueueNotificationJob(
  queue: Queue<NotificationJobData>,
  scheduledNotificationId: string,
  fireAt: Date,
): Promise<void> {
  await queue.remove(scheduledNotificationId);
  const delay = Math.max(0, fireAt.getTime() - Date.now());
  await queue.add(
    'fire',
    { scheduledNotificationId },
    {
      jobId: scheduledNotificationId,
      delay,
      attempts: JOB_ATTEMPTS,
      backoff: { type: 'exponential', delay: JOB_BACKOFF_MS },
      removeOnComplete: true,
      // Kept for visibility/inspection — BullMQ's failed set is this
      // engine's dead-letter queue.
      removeOnFail: false,
    },
  );
}
