import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { CalendarEvent } from '@prisma/client';
import { DateTime } from 'luxon';
import { rrulestr } from 'rrule';
import { DashboardCacheService } from '../dashboard/dashboard-cache.service';
import { CyclesService } from '../cycles/cycles.service';
import { NotificationsService } from '../notifications/scheduling/notifications.service';
import { PrismaService } from '../../infra/prisma/prisma.service';
import {
  CalendarEventResponseDto,
  CreateCalendarEventDto,
  UpdateCalendarEventDto,
} from './dto/calendar-event.dto';
import {
  CalendarRangeQueryDto,
  CalendarUpcomingQueryDto,
} from './dto/calendar-query.dto';
import { CalendarRangeResponseDto } from './dto/calendar-response.dto';
import { DailyNoteResponseDto, UpsertDailyNoteDto } from './dto/daily-note.dto';

@Injectable()
export class CalendarService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
    private readonly cycles: CyclesService,
    private readonly dashboardCache: DashboardCacheService,
  ) {}

  async createEvent(
    userId: string,
    dto: CreateCalendarEventDto,
  ): Promise<CalendarEventResponseDto> {
    const existing = await this.prisma.calendarEvent.findUnique({
      where: {
        userId_clientGeneratedId: {
          userId,
          clientGeneratedId: dto.clientGeneratedId,
        },
      },
    });
    if (existing) {
      return this.mapEvent(existing);
    }

    const startAt = this.parseInstant(dto.startAt, 'startAt');
    const endAt = dto.endAt ? this.parseInstant(dto.endAt, 'endAt') : null;
    this.assertEventRange(startAt, endAt);
    this.assertRrule(dto.recurrenceRule, startAt);

    const row = await this.prisma.calendarEvent.create({
      data: {
        userId,
        clientGeneratedId: dto.clientGeneratedId,
        title: dto.title,
        description: dto.description,
        startAt,
        endAt,
        allDay: dto.allDay ?? false,
        recurrenceRule: dto.recurrenceRule,
        reminderOffsetsMinutes: dto.reminderOffsetsMinutes ?? [],
      },
    });

    await this.rescheduleReminders(row);
    await this.dashboardCache.invalidateUser(userId);
    return this.mapEvent(row);
  }

  async updateEvent(
    userId: string,
    id: string,
    dto: UpdateCalendarEventDto,
  ): Promise<CalendarEventResponseDto> {
    const existing = await this.findOwnedEvent(userId, id);
    const startAt = dto.startAt
      ? this.parseInstant(dto.startAt, 'startAt')
      : existing.startAt;
    const endAt =
      dto.endAt === undefined
        ? existing.endAt
        : dto.endAt
          ? this.parseInstant(dto.endAt, 'endAt')
          : null;
    const recurrenceRule =
      dto.recurrenceRule === undefined
        ? existing.recurrenceRule
        : dto.recurrenceRule;

    this.assertEventRange(startAt, endAt);
    this.assertRrule(recurrenceRule, startAt);

    const row = await this.prisma.calendarEvent.update({
      where: { id },
      data: {
        title: dto.title ?? existing.title,
        description:
          dto.description === undefined
            ? existing.description
            : dto.description,
        startAt,
        endAt,
        allDay: dto.allDay ?? existing.allDay,
        recurrenceRule,
        reminderOffsetsMinutes:
          dto.reminderOffsetsMinutes ?? existing.reminderOffsetsMinutes,
      },
    });

    await this.cancelReminders(userId, id);
    await this.rescheduleReminders(row);
    await this.dashboardCache.invalidateUser(userId);
    return this.mapEvent(row);
  }

  async deleteEvent(userId: string, id: string): Promise<void> {
    const existing = await this.prisma.calendarEvent.findFirst({
      where: { id, userId, deletedAt: null },
    });
    if (!existing) {
      return;
    }

    await this.prisma.calendarEvent.update({
      where: { id },
      data: { deletedAt: new Date() },
    });
    await this.cancelReminders(userId, id);
    await this.dashboardCache.invalidateUser(userId);
  }

  async getRange(
    userId: string,
    query: CalendarRangeQueryDto,
  ): Promise<CalendarRangeResponseDto> {
    const from = this.parseInstant(query.from, 'from');
    const to = this.parseInstant(query.to, 'to');
    if (to <= from) {
      throw new BadRequestException({
        code: 'INVALID_CALENDAR_RANGE',
        message: 'to must be after from.',
      });
    }

    const [events, notes, virtualEntries] = await Promise.all([
      this.loadEventOccurrences(userId, from, to),
      this.loadNotes(userId, from, to),
      this.loadCycleVirtualEntries(userId, from, to),
    ]);

    return {
      from: from.toISOString(),
      to: to.toISOString(),
      events: [...events, ...virtualEntries].sort((left, right) =>
        left.startAt.localeCompare(right.startAt),
      ),
      notes,
    };
  }

  async getUpcoming(
    userId: string,
    query: CalendarUpcomingQueryDto,
  ): Promise<CalendarEventResponseDto[]> {
    const from = query.from
      ? this.parseInstant(query.from, 'from')
      : new Date();
    const to = DateTime.fromJSDate(from).plus({ days: 14 }).toJSDate();
    return (
      await this.getRange(userId, {
        from: from.toISOString(),
        to: to.toISOString(),
      })
    ).events.slice(0, 10);
  }

  async upsertNote(
    userId: string,
    localDate: string,
    dto: UpsertDailyNoteDto,
  ): Promise<DailyNoteResponseDto> {
    const date = this.parseLocalDate(localDate);
    const row = await this.prisma.calendarDailyNote.upsert({
      where: { userId_localDate: { userId, localDate: date } },
      create: { userId, localDate: date, note: dto.note },
      update: { note: dto.note },
    });
    await this.dashboardCache.invalidateUser(userId);
    return this.mapNote(row);
  }

  async deleteNote(userId: string, localDate: string): Promise<void> {
    const date = this.parseLocalDate(localDate);
    await this.prisma.calendarDailyNote.deleteMany({
      where: { userId, localDate: date },
    });
    await this.dashboardCache.invalidateUser(userId);
  }

  async getUpcomingForDashboard(userId: string): Promise<unknown> {
    const events = await this.getUpcoming(userId, {});
    return { events: events.slice(0, 5) };
  }

  private async findOwnedEvent(
    userId: string,
    id: string,
  ): Promise<CalendarEvent> {
    const existing = await this.prisma.calendarEvent.findFirst({
      where: { id, userId, deletedAt: null },
    });
    if (!existing) {
      throw new NotFoundException({
        code: 'CALENDAR_EVENT_NOT_FOUND',
        message: 'Calendar event not found.',
      });
    }
    return existing;
  }

  private async loadEventOccurrences(
    userId: string,
    from: Date,
    to: Date,
  ): Promise<CalendarEventResponseDto[]> {
    const rows = await this.prisma.calendarEvent.findMany({
      where: {
        userId,
        deletedAt: null,
        startAt: { lte: to },
      },
      orderBy: { startAt: 'asc' },
    });

    return rows.flatMap((row) => this.expandEvent(row, from, to));
  }

  private expandEvent(
    row: CalendarEvent,
    from: Date,
    to: Date,
  ): CalendarEventResponseDto[] {
    if (!row.recurrenceRule) {
      return row.endAt && row.endAt < from ? [] : [this.mapEvent(row)];
    }

    const durationMs =
      (row.endAt?.getTime() ?? row.startAt.getTime()) - row.startAt.getTime();
    const rule = rrulestr(row.recurrenceRule, { dtstart: row.startAt });
    return rule.between(from, to, true).map((startAt, index) => ({
      ...this.mapEvent(row),
      id: `${row.id}:${index}:${startAt.toISOString()}`,
      startAt: startAt.toISOString(),
      endAt:
        durationMs > 0
          ? new Date(startAt.getTime() + durationMs).toISOString()
          : null,
    }));
  }

  private async loadNotes(
    userId: string,
    from: Date,
    to: Date,
  ): Promise<DailyNoteResponseDto[]> {
    const fromDate = DateTime.fromJSDate(from, { zone: 'utc' })
      .startOf('day')
      .toJSDate();
    const toDate = DateTime.fromJSDate(to, { zone: 'utc' })
      .endOf('day')
      .toJSDate();
    const rows = await this.prisma.calendarDailyNote.findMany({
      where: { userId, localDate: { gte: fromDate, lte: toDate } },
      orderBy: { localDate: 'asc' },
    });
    return rows.map((row) => this.mapNote(row));
  }

  private async loadCycleVirtualEntries(
    userId: string,
    from: Date,
    to: Date,
  ): Promise<CalendarEventResponseDto[]> {
    const profile = await this.prisma.userProfile.findUnique({
      where: { userId },
    });
    if (!profile) {
      return [];
    }

    const start = DateTime.fromJSDate(from, { zone: 'utc' }).setZone(
      profile.timezone,
    );
    const end = DateTime.fromJSDate(to, { zone: 'utc' }).setZone(
      profile.timezone,
    );
    const months = new Set<string>();
    for (
      let cursor = start.startOf('month');
      cursor <= end.endOf('month');
      cursor = cursor.plus({ months: 1 })
    ) {
      months.add(cursor.toFormat('yyyy-MM'));
    }

    const calendars = await Promise.all(
      [...months].map((month) => this.cycles.getCalendar(userId, { month })),
    );
    const entries: CalendarEventResponseDto[] = [];
    for (const calendar of calendars) {
      for (const day of calendar.days) {
        if (
          day.classification !== 'predicted_period' &&
          day.classification !== 'ovulation_day' &&
          day.classification !== 'fertile_window'
        ) {
          continue;
        }
        const localStart = DateTime.fromISO(day.date, {
          zone: profile.timezone,
        }).startOf('day');
        if (
          localStart < start.startOf('day') ||
          localStart > end.endOf('day')
        ) {
          continue;
        }
        entries.push({
          id: `cycle:${day.classification}:${day.date}`,
          clientGeneratedId: null,
          title: this.cycleTitle(day.classification),
          description: null,
          startAt: localStart.toUTC().toISO()!,
          endAt: localStart.endOf('day').toUTC().toISO(),
          allDay: true,
          recurrenceRule: null,
          reminderOffsetsMinutes: [],
          readonly: true,
          source: 'cycle_prediction',
          type: day.classification,
        });
      }
    }
    return entries;
  }

  private async rescheduleReminders(row: CalendarEvent): Promise<void> {
    await Promise.all(
      row.reminderOffsetsMinutes.map((offset) =>
        this.notifications.schedule({
          userId: row.userId,
          category: 'custom_event_reminder',
          referenceId: `${row.id}:${offset}`,
          fireAt: new Date(row.startAt.getTime() - offset * 60_000),
          payload: {
            title: row.title,
            body: row.description ?? 'Calendar reminder',
            calendarEventId: row.id,
            offsetMinutes: offset,
          },
        }),
      ),
    );
  }

  private async cancelReminders(
    userId: string,
    eventId: string,
  ): Promise<void> {
    const rows = await this.prisma.scheduledNotification.findMany({
      where: {
        userId,
        category: 'custom_event_reminder',
        referenceId: { startsWith: `${eventId}:` },
        status: 'pending',
      },
      select: { id: true },
    });
    await Promise.all(rows.map((row) => this.notifications.cancel(row.id)));
  }

  private parseInstant(value: string, field: string): Date {
    const parsed = DateTime.fromISO(value, { zone: 'utc' });
    if (!parsed.isValid) {
      throw new BadRequestException({
        code: 'INVALID_DATE',
        message: `${field} must be a valid ISO timestamp.`,
      });
    }
    return parsed.toJSDate();
  }

  private parseLocalDate(value: string): Date {
    const parsed = DateTime.fromISO(value, { zone: 'utc' });
    if (!parsed.isValid || value.length < 10) {
      throw new BadRequestException({
        code: 'INVALID_DATE',
        message: 'localDate must be YYYY-MM-DD.',
      });
    }
    return parsed.startOf('day').toJSDate();
  }

  private assertEventRange(startAt: Date, endAt: Date | null): void {
    if (endAt && endAt <= startAt) {
      throw new BadRequestException({
        code: 'INVALID_EVENT_RANGE',
        message: 'endAt must be after startAt.',
      });
    }
  }

  private assertRrule(rule: string | null | undefined, startAt: Date): void {
    if (!rule) {
      return;
    }
    try {
      rrulestr(rule, { dtstart: startAt }).between(startAt, startAt, true);
    } catch {
      throw new BadRequestException({
        code: 'INVALID_RRULE',
        message: 'recurrenceRule must be a valid RFC 5545 RRULE string.',
      });
    }
  }

  private mapEvent(row: CalendarEvent): CalendarEventResponseDto {
    return {
      id: row.id,
      clientGeneratedId: row.clientGeneratedId,
      title: row.title,
      description: row.description,
      startAt: row.startAt.toISOString(),
      endAt: row.endAt ? row.endAt.toISOString() : null,
      allDay: row.allDay,
      recurrenceRule: row.recurrenceRule,
      reminderOffsetsMinutes: row.reminderOffsetsMinutes,
      readonly: false,
      source: 'event',
      type: 'event',
    };
  }

  private mapNote(row: {
    id: string;
    localDate: Date;
    note: string;
    updatedAt: Date;
  }): DailyNoteResponseDto {
    return {
      id: row.id,
      localDate: DateTime.fromJSDate(row.localDate, {
        zone: 'utc',
      }).toISODate()!,
      note: row.note,
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  private cycleTitle(classification: string): string {
    if (classification === 'predicted_period') {
      return 'Predicted period';
    }
    if (classification === 'ovulation_day') {
      return 'Predicted ovulation';
    }
    return 'Fertile window';
  }
}
