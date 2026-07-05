/**
 * Exactly one of `recurringLocalTime` or `fireAt` must be provided:
 *
 * - `recurringLocalTime` — "8:00 AM in the user's timezone", recurring daily.
 *   Used by categories like water/period/ovulation/journal/routine reminders.
 * - `fireAt` — a single absolute UTC instant, fired once. Used for
 *   categories anchored to a specific moment (e.g. a calendar event
 *   reminder N minutes before a specific meeting).
 */
export interface ScheduleParams {
  userId: string;
  category: string;
  /**
   * Discriminates multiple concurrent instances of the same category for the
   * same user (e.g. one `custom_event_reminder` per calendar event). Omit for
   * singleton-per-user categories.
   */
  referenceId?: string;
  /** Opaque data carried through to the delivery message/log — never interpreted by the engine itself. */
  payload?: Record<string, unknown>;
  recurringLocalTime?: { time: string; timezone: string };
  fireAt?: Date;
}

export interface NotificationJobData {
  scheduledNotificationId: string;
}
