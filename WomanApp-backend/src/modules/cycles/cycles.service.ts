import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { FlowIntensity, LogSource } from '@prisma/client';
import { DateTime } from 'luxon';
import { DashboardCacheService } from '../dashboard/dashboard-cache.service';
import { PrismaService } from '../../infra/prisma/prisma.service';
import { NotificationsService } from '../notifications/scheduling/notifications.service';
import {
  CYCLE_PREDICTION_DISCLAIMER,
  CYCLE_SYMPTOM_TAG_SET,
} from './cycles.constants';
import { CalendarQueryDto } from './dto/calendar-query.dto';
import {
  CalendarResponseDto,
  CycleDayClassification,
  CyclePhase,
} from './dto/calendar-response.dto';
import { CreatePeriodDto } from './dto/create-period.dto';
import { CreateSymptomDto } from './dto/create-symptom.dto';
import { DeletePeriodDto } from './dto/delete-period.dto';
import { PeriodResponseDto } from './dto/period-response.dto';
import { StatsResponseDto } from './dto/stats-response.dto';
import { SymptomResponseDto } from './dto/symptom-response.dto';
import { UpdatePeriodDto } from './dto/update-period.dto';
import {
  CycleLogAnchor,
  CyclePredictionSummary,
  predictCycleSummary,
} from './prediction/cycle-prediction.engine';

interface PeriodRow {
  id: string;
  clientGeneratedId: string;
  occurredAt: Date;
  endDate: Date | null;
  flowIntensity: FlowIntensity;
  source: LogSource;
  createdAt: Date;
  updatedAt: Date;
}

interface SymptomRow {
  id: string;
  clientGeneratedId: string;
  occurredAt: Date;
  tags: string[];
  source: LogSource;
  createdAt: Date;
  updatedAt: Date;
}

function localDay(value: Date, timezone: string): DateTime {
  return DateTime.fromJSDate(value, { zone: 'utc' })
    .setZone(timezone)
    .startOf('day');
}

function localDateStringToUtc(
  date: string,
  timezone: string,
  endOfDay = false,
): Date {
  const local = DateTime.fromISO(date, { zone: timezone });
  if (!local.isValid) {
    throw new BadRequestException({
      code: 'INVALID_DATE',
      message: `"${date}" is not a valid date.`,
    });
  }
  return (endOfDay ? local.endOf('day') : local.startOf('day'))
    .toUTC()
    .toJSDate();
}

function mapPeriod(row: PeriodRow): PeriodResponseDto {
  return {
    id: row.id,
    clientGeneratedId: row.clientGeneratedId,
    startDate: row.occurredAt.toISOString(),
    endDate: row.endDate ? row.endDate.toISOString() : null,
    flowIntensity: row.flowIntensity,
    source: row.source,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function mapSymptom(row: SymptomRow): SymptomResponseDto {
  return {
    id: row.id,
    clientGeneratedId: row.clientGeneratedId,
    occurredAt: row.occurredAt.toISOString(),
    tags: row.tags,
    source: row.source,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export interface CycleDashboardStatusDto {
  currentCycleDay: number | null;
  currentPhase: CyclePhase | null;
  statusColor: 'red' | 'orange' | 'purple' | 'blue' | 'gray';
  statusLabel: string;
  daysUntilNextPeriod: number | null;
  nextPeriodStart: string | null;
  confidence: CyclePredictionSummary['confidence'];
}

@Injectable()
export class CyclesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
    private readonly config: ConfigService,
    private readonly dashboardCache: DashboardCacheService,
  ) {}

  async createPeriod(
    userId: string,
    dto: CreatePeriodDto,
  ): Promise<PeriodResponseDto> {
    const profile = await this.prisma.userProfile.findUniqueOrThrow({
      where: { userId },
    });
    const existing = await this.prisma.periodLog.findUnique({
      where: {
        userId_clientGeneratedId: {
          userId,
          clientGeneratedId: dto.clientGeneratedId,
        },
      },
    });
    if (existing) {
      return mapPeriod(existing as PeriodRow);
    }

    const startDate = localDateStringToUtc(dto.startDate, profile.timezone);
    const endDate = dto.endDate
      ? localDateStringToUtc(dto.endDate, profile.timezone, true)
      : null;

    await this.assertNoOverlap(userId, startDate, endDate);

    const row = await this.prisma.periodLog.create({
      data: {
        userId,
        clientGeneratedId: dto.clientGeneratedId,
        occurredAt: startDate,
        endDate,
        flowIntensity: dto.flowIntensity,
      },
    });

    await this.rescheduleCycleNotifications(userId);
    await this.dashboardCache.invalidateUser(userId);
    return mapPeriod(row as PeriodRow);
  }

  async updatePeriod(
    userId: string,
    id: string,
    dto: UpdatePeriodDto,
  ): Promise<PeriodResponseDto> {
    const profile = await this.prisma.userProfile.findUniqueOrThrow({
      where: { userId },
    });
    const existing = (await this.prisma.periodLog.findFirst({
      where: { id, userId, deletedAt: null },
    })) as PeriodRow | null;
    if (!existing) {
      throw new NotFoundException({
        code: 'PERIOD_LOG_NOT_FOUND',
        message: 'Period log not found.',
      });
    }

    const startDate = dto.startDate
      ? localDateStringToUtc(dto.startDate, profile.timezone)
      : existing.occurredAt;
    const endDate =
      dto.endDate === undefined
        ? existing.endDate
        : localDateStringToUtc(dto.endDate, profile.timezone, true);

    await this.assertNoOverlap(userId, startDate, endDate, id);

    const row = (await this.prisma.periodLog.update({
      where: { id },
      data: {
        occurredAt: startDate,
        endDate,
        flowIntensity: dto.flowIntensity ?? existing.flowIntensity,
      },
    })) as PeriodRow;

    await this.rescheduleCycleNotifications(userId);
    await this.dashboardCache.invalidateUser(userId);
    return mapPeriod(row);
  }

  async deletePeriod(
    userId: string,
    id: string,
    dto: DeletePeriodDto,
  ): Promise<void> {
    void dto.clientGeneratedId;
    const existing = await this.prisma.periodLog.findFirst({
      where: { id, userId, deletedAt: null },
    });
    if (!existing) {
      return;
    }

    await this.prisma.periodLog.update({
      where: { id },
      data: { deletedAt: new Date() },
    });
    await this.rescheduleCycleNotifications(userId);
    await this.dashboardCache.invalidateUser(userId);
  }

  async logSymptoms(
    userId: string,
    dto: CreateSymptomDto,
  ): Promise<SymptomResponseDto> {
    await this.prisma.userProfile.findUniqueOrThrow({ where: { userId } });

    const existing = await this.prisma.symptomLog.findUnique({
      where: {
        userId_clientGeneratedId: {
          userId,
          clientGeneratedId: dto.clientGeneratedId,
        },
      },
    });
    if (existing) {
      return mapSymptom(existing as SymptomRow);
    }

    const invalidTags = dto.tags.filter(
      (tag) => !CYCLE_SYMPTOM_TAG_SET.has(tag),
    );
    if (invalidTags.length > 0) {
      throw new BadRequestException({
        code: 'INVALID_SYMPTOM_TAG',
        message: `Unknown symptom tags: ${invalidTags.join(', ')}.`,
      });
    }

    const occurredAt = DateTime.fromISO(dto.occurredAt, { zone: 'utc' });
    if (!occurredAt.isValid) {
      throw new BadRequestException({
        code: 'INVALID_DATE',
        message: 'occurredAt must be a valid ISO date/time.',
      });
    }

    const row = (await this.prisma.symptomLog.create({
      data: {
        userId,
        clientGeneratedId: dto.clientGeneratedId,
        occurredAt: occurredAt.toJSDate(),
        tags: [...new Set(dto.tags)],
      },
    })) as SymptomRow;

    await this.dashboardCache.invalidateUser(userId);
    return mapSymptom(row);
  }

  async getCalendar(
    userId: string,
    dto: CalendarQueryDto,
  ): Promise<CalendarResponseDto> {
    const profile = await this.prisma.userProfile.findUniqueOrThrow({
      where: { userId },
    });
    const summary = await this.getPredictionSummary(userId, profile.timezone);

    const monthStart = DateTime.fromFormat(dto.month, 'yyyy-MM', {
      zone: profile.timezone,
    }).startOf('month');
    if (!monthStart.isValid) {
      throw new BadRequestException({
        code: 'INVALID_MONTH',
        message: 'month must be YYYY-MM.',
      });
    }
    const monthEnd = monthStart.endOf('month');

    const periodLogs = (await this.prisma.periodLog.findMany({
      where: {
        userId,
        deletedAt: null,
        occurredAt: { lte: monthEnd.toUTC().toJSDate() },
      },
      orderBy: { occurredAt: 'asc' },
    })) as PeriodRow[];

    const today = DateTime.now().setZone(profile.timezone).startOf('day');
    const currentCycleDay = summary.currentCycleStart
      ? Math.max(
          1,
          Math.floor(today.diff(summary.currentCycleStart, 'days').days) + 1,
        )
      : 1;
    const currentPhase = this.phaseForDay(
      today,
      summary,
      periodLogs,
      profile.timezone,
    );

    const days: CalendarResponseDto['days'] = [];
    for (
      let cursor = monthStart;
      cursor <= monthEnd;
      cursor = cursor.plus({ days: 1 })
    ) {
      days.push({
        date: cursor.toISODate()!,
        classification: this.classifyDay(
          cursor,
          periodLogs,
          summary,
          profile.timezone,
        ),
      });
    }

    return {
      month: dto.month,
      timezone: profile.timezone,
      currentCycleDay,
      currentPhase,
      days,
    };
  }

  async getStats(userId: string): Promise<StatsResponseDto> {
    const profile = await this.prisma.userProfile.findUniqueOrThrow({
      where: { userId },
    });
    const periodLogs = (await this.prisma.periodLog.findMany({
      where: { userId, deletedAt: null },
      orderBy: { occurredAt: 'asc' },
    })) as PeriodRow[];

    const cycleLengths = periodLogs
      .slice(1)
      .map((current, index) =>
        Math.max(
          1,
          Math.round(
            localDay(current.occurredAt, profile.timezone).diff(
              localDay(periodLogs[index].occurredAt, profile.timezone),
              'days',
            ).days,
          ),
        ),
      );

    const periodLengths = periodLogs
      .filter((log) => log.endDate)
      .map((log) =>
        Math.max(
          1,
          Math.round(
            localDay(log.endDate!, profile.timezone).diff(
              localDay(log.occurredAt, profile.timezone),
              'days',
            ).days + 1,
          ),
        ),
      );

    const averageCycleLength =
      cycleLengths.length > 0
        ? cycleLengths.reduce((sum, value) => sum + value, 0) /
          cycleLengths.length
        : profile.avgCycleLength;
    const averagePeriodLength =
      periodLengths.length > 0
        ? periodLengths.reduce((sum, value) => sum + value, 0) /
          periodLengths.length
        : profile.avgPeriodLength;
    const cycleLengthStdDev =
      cycleLengths.length > 0
        ? Math.sqrt(
            cycleLengths.reduce(
              (sum, value) => sum + (value - averageCycleLength) ** 2,
              0,
            ) / cycleLengths.length,
          )
        : 0;

    return {
      cycleLengths,
      averageCycleLength,
      cycleLengthStdDev,
      periodLengths,
      averagePeriodLength,
      completeCycleCount: cycleLengths.length,
    };
  }

  async getDashboardStatus(userId: string): Promise<CycleDashboardStatusDto> {
    const profile = await this.prisma.userProfile.findUniqueOrThrow({
      where: { userId },
    });
    const periodLogs = (await this.prisma.periodLog.findMany({
      where: { userId, deletedAt: null },
      orderBy: { occurredAt: 'asc' },
    })) as PeriodRow[];
    const summary = await this.getPredictionSummary(userId, profile.timezone);
    const today = DateTime.now().setZone(profile.timezone).startOf('day');
    const currentCycleDay = summary.currentCycleStart
      ? Math.max(
          1,
          Math.floor(today.diff(summary.currentCycleStart, 'days').days) + 1,
        )
      : null;
    const currentPhase =
      periodLogs.length > 0
        ? this.phaseForDay(today, summary, periodLogs, profile.timezone)
        : null;

    const status = this.classifyDashboardStatus(
      currentPhase,
      currentCycleDay,
      summary,
      today,
    );
    return {
      currentCycleDay,
      currentPhase,
      statusColor: status.color,
      statusLabel: status.label,
      daysUntilNextPeriod: Math.max(
        0,
        Math.ceil(
          summary.nextPeriodStart.startOf('day').diff(today, 'days').days,
        ),
      ),
      nextPeriodStart: summary.nextPeriodStart.toISO(),
      confidence: summary.confidence,
    };
  }

  private async getPredictionSummary(
    userId: string,
    timezone: string,
  ): Promise<CyclePredictionSummary> {
    const profile = await this.prisma.userProfile.findUniqueOrThrow({
      where: { userId },
    });
    const logs = (await this.prisma.periodLog.findMany({
      where: { userId, deletedAt: null },
      orderBy: { occurredAt: 'asc' },
    })) as PeriodRow[];

    return predictCycleSummary({
      logs: logs.map(
        (log) =>
          ({
            occurredAt: log.occurredAt,
            endDate: log.endDate,
          }) satisfies CycleLogAnchor,
      ),
      timezone,
      windowSize: this.config.getOrThrow<{ windowSize: number }>(
        'cyclePrediction',
      ).windowSize,
      fallbackCycleLengthDays: profile.avgCycleLength,
      fallbackPeriodLengthDays: profile.avgPeriodLength,
      now: new Date(),
    });
  }

  private classifyDay(
    day: DateTime,
    periodLogs: PeriodRow[],
    summary: CyclePredictionSummary,
    timezone: string,
  ): CycleDayClassification {
    const dayStart = day.startOf('day');
    const dayEnd = day.endOf('day');

    const loggedPeriod = periodLogs.some((log) => {
      const start = localDay(log.occurredAt, timezone);
      const end = log.endDate ? localDay(log.endDate, timezone) : start;
      return dayStart <= end && dayEnd >= start;
    });
    if (loggedPeriod) {
      return 'logged_period';
    }

    if (
      dayStart >= summary.nextPeriodStart.startOf('day') &&
      dayStart <= summary.predictedPeriodEnd.startOf('day')
    ) {
      return 'predicted_period';
    }
    if (dayStart.hasSame(summary.ovulationDay, 'day')) {
      return 'ovulation_day';
    }
    if (
      dayStart >= summary.fertileWindowStart.startOf('day') &&
      dayStart <= summary.fertileWindowEnd.endOf('day')
    ) {
      return 'fertile_window';
    }
    return 'none';
  }

  private phaseForDay(
    day: DateTime,
    summary: CyclePredictionSummary,
    periodLogs: PeriodRow[],
    timezone: string,
  ): CyclePhase {
    if (
      this.classifyDay(day, periodLogs, summary, timezone) === 'logged_period'
    ) {
      return 'menstrual';
    }
    if (day.hasSame(summary.ovulationDay, 'day')) {
      return 'ovulation';
    }
    if (day < summary.ovulationDay.startOf('day')) {
      return 'follicular';
    }
    return 'luteal';
  }

  private async rescheduleCycleNotifications(userId: string): Promise<void> {
    const profile = await this.prisma.userProfile.findUniqueOrThrow({
      where: { userId },
    });
    const summary = await this.getPredictionSummary(userId, profile.timezone);

    const periodApproachingAt = summary.nextPeriodStart
      .minus({ days: 2 })
      .set({ hour: 9, minute: 0, second: 0, millisecond: 0 })
      .toUTC()
      .toJSDate();
    const ovulationAt = summary.ovulationDay
      .set({ hour: 9, minute: 0, second: 0, millisecond: 0 })
      .toUTC()
      .toJSDate();

    await this.notifications.schedule({
      userId,
      category: 'period_approaching',
      fireAt: periodApproachingAt,
      payload: {
        disclaimer: CYCLE_PREDICTION_DISCLAIMER,
        nextPeriodStart: summary.nextPeriodStart.toISO(),
      },
    });
    await this.notifications.schedule({
      userId,
      category: 'ovulation_window',
      fireAt: ovulationAt,
      payload: {
        disclaimer: CYCLE_PREDICTION_DISCLAIMER,
        ovulationDay: summary.ovulationDay.toISO(),
      },
    });
  }

  private classifyDashboardStatus(
    phase: CyclePhase | null,
    currentCycleDay: number | null,
    summary: CyclePredictionSummary,
    today: DateTime,
  ): { color: 'red' | 'orange' | 'purple' | 'blue' | 'gray'; label: string } {
    if (!phase) {
      return { color: 'gray', label: 'No period logs yet' };
    }
    if (today.hasSame(summary.ovulationDay, 'day')) {
      return { color: 'purple', label: 'Ovulation day' };
    }
    if (
      today >= summary.fertileWindowStart.startOf('day') &&
      today <= summary.fertileWindowEnd.endOf('day')
    ) {
      return { color: 'blue', label: 'Fertile window' };
    }
    if (phase === 'menstrual') {
      return {
        color: 'red',
        label: currentCycleDay
          ? `Cycle day ${currentCycleDay}`
          : 'Menstrual phase',
      };
    }
    if (phase === 'follicular') {
      return {
        color: 'orange',
        label: currentCycleDay
          ? `Cycle day ${currentCycleDay}`
          : 'Follicular phase',
      };
    }
    return {
      color: 'purple',
      label: currentCycleDay ? `Cycle day ${currentCycleDay}` : 'Luteal phase',
    };
  }

  async syncPeriodOperation(
    userId: string,
    input: {
      op: 'create' | 'update' | 'upsert' | 'delete';
      clientGeneratedId: string;
      occurredAt: string;
      payload: { endDate?: string | null; flowIntensity?: FlowIntensity };
    },
  ): Promise<PeriodResponseDto | null> {
    const profile = await this.prisma.userProfile.findUniqueOrThrow({
      where: { userId },
    });
    const existing = await this.prisma.periodLog.findUnique({
      where: {
        userId_clientGeneratedId: {
          userId,
          clientGeneratedId: input.clientGeneratedId,
        },
      },
    });

    if (input.op === 'delete') {
      if (!existing || existing.deletedAt) {
        return existing ? mapPeriod(existing as PeriodRow) : null;
      }

      const row = (await this.prisma.periodLog.update({
        where: { id: existing.id },
        data: { deletedAt: new Date(), source: 'sync' },
      })) as PeriodRow;
      await this.rescheduleCycleNotifications(userId);
      await this.dashboardCache.invalidateUser(userId);
      return mapPeriod(row);
    }

    const startDate = DateTime.fromISO(input.occurredAt, { zone: 'utc' });
    if (!startDate.isValid) {
      throw new BadRequestException({
        code: 'INVALID_DATE',
        message: 'occurred_at must be a valid ISO timestamp.',
      });
    }

    const endDate =
      input.payload.endDate === undefined || input.payload.endDate === null
        ? null
        : localDateStringToUtc(input.payload.endDate, profile.timezone, true);

    await this.assertNoOverlap(
      userId,
      startDate.toJSDate(),
      endDate,
      existing?.id,
    );

    const row = (await this.prisma.periodLog.upsert({
      where: {
        userId_clientGeneratedId: {
          userId,
          clientGeneratedId: input.clientGeneratedId,
        },
      },
      create: {
        userId,
        clientGeneratedId: input.clientGeneratedId,
        occurredAt: startDate.toJSDate(),
        endDate,
        flowIntensity: input.payload.flowIntensity ?? 'medium',
        source: 'sync',
      },
      update: {
        occurredAt: startDate.toJSDate(),
        endDate,
        flowIntensity: input.payload.flowIntensity ?? 'medium',
        deletedAt: null,
        source: 'sync',
      },
    })) as PeriodRow;

    await this.rescheduleCycleNotifications(userId);
    await this.dashboardCache.invalidateUser(userId);
    return mapPeriod(row);
  }

  private async assertNoOverlap(
    userId: string,
    startDate: Date,
    endDate: Date | null,
    ignoreId?: string,
  ): Promise<void> {
    const rows = (await this.prisma.periodLog.findMany({
      where: {
        userId,
        deletedAt: null,
        ...(ignoreId ? { NOT: { id: ignoreId } } : {}),
      },
      select: { occurredAt: true, endDate: true },
    })) as Array<{ occurredAt: Date; endDate: Date | null }>;

    const newStart = startDate.getTime();
    const newEnd = endDate?.getTime() ?? Number.POSITIVE_INFINITY;
    for (const row of rows) {
      const existingStart = row.occurredAt.getTime();
      const existingEnd = row.endDate?.getTime() ?? Number.POSITIVE_INFINITY;
      const overlaps = existingStart <= newEnd && newStart <= existingEnd;
      if (overlaps) {
        throw new ConflictException({
          code: 'PERIOD_OVERLAP',
          message: 'The new period overlaps an existing period log.',
        });
      }
    }
  }
}
