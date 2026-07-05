import { BadRequestException, Injectable } from '@nestjs/common';
import { DateTime } from 'luxon';

const LOCAL_TIME_PATTERN = /^([01]\d|2[0-3]):([0-5]\d)$/;

/**
 * Pure timezone arithmetic — no I/O, fully unit-testable. Kept isolated from
 * the scheduling service so "does this compute the right UTC instant" can be
 * tested without BullMQ/Prisma/Redis in the loop.
 */
@Injectable()
export class NextFireCalculatorService {
  /**
   * The next UTC instant a given local wall-clock time ("HH:mm") next occurs
   * in `timezone`, strictly after `from`. DST-safe: uses luxon's IANA-aware
   * zone math rather than a fixed offset, so a 30-minute or 1-hour DST shift
   * between `from` and the target day doesn't produce a wrong instant.
   */
  nextDailyOccurrenceUtc(
    localTime: string,
    timezone: string,
    from: Date = new Date(),
  ): Date {
    const match = LOCAL_TIME_PATTERN.exec(localTime);
    if (!match) {
      throw new BadRequestException({
        code: 'INVALID_LOCAL_TIME',
        message: `localTime must be "HH:mm" (24-hour), got "${localTime}".`,
      });
    }
    const hour = Number(match[1]);
    const minute = Number(match[2]);

    const nowLocal = DateTime.fromJSDate(from, { zone: timezone });
    if (!nowLocal.isValid) {
      throw new BadRequestException({
        code: 'INVALID_TIMEZONE',
        message: `"${timezone}" is not a recognized IANA time zone.`,
      });
    }

    let candidate = nowLocal.set({
      hour,
      minute,
      second: 0,
      millisecond: 0,
    });
    if (candidate <= nowLocal) {
      candidate = candidate.plus({ days: 1 });
    }

    return candidate.toUTC().toJSDate();
  }

  /**
   * Whether `instant` (evaluated in `timezone`) falls inside the quiet-hours
   * window `[start, end)`. Handles the common overnight window (e.g.
   * 22:00–07:00) where `start > end` by wrapping across midnight.
   */
  isWithinQuietHours(
    instant: Date,
    timezone: string,
    start: string,
    end: string,
  ): boolean {
    const startMatch = LOCAL_TIME_PATTERN.exec(start);
    const endMatch = LOCAL_TIME_PATTERN.exec(end);
    if (!startMatch || !endMatch) {
      throw new BadRequestException({
        code: 'INVALID_LOCAL_TIME',
        message: 'quietHoursStart/quietHoursEnd must be "HH:mm" (24-hour).',
      });
    }

    const local = DateTime.fromJSDate(instant, { zone: timezone });
    const nowMinutes = local.hour * 60 + local.minute;
    const startMinutes = Number(startMatch[1]) * 60 + Number(startMatch[2]);
    const endMinutes = Number(endMatch[1]) * 60 + Number(endMatch[2]);

    if (startMinutes === endMinutes) {
      // A zero-width window means "always quiet" would be a footgun; treat as "never quiet".
      return false;
    }
    if (startMinutes < endMinutes) {
      return nowMinutes >= startMinutes && nowMinutes < endMinutes;
    }
    // Wraps past midnight, e.g. 22:00–07:00.
    return nowMinutes >= startMinutes || nowMinutes < endMinutes;
  }

  /** The next UTC instant quiet hours end, evaluated relative to `from`. */
  nextQuietHoursEndUtc(
    timezone: string,
    end: string,
    from: Date = new Date(),
  ): Date {
    return this.nextDailyOccurrenceUtc(end, timezone, from);
  }
}
