import { BadRequestException, Injectable } from '@nestjs/common';
import { UnitSystem } from '@prisma/client';
import { DateTime } from 'luxon';
import { DashboardCacheService } from '../dashboard/dashboard-cache.service';
import { PrismaService } from '../../infra/prisma/prisma.service';
import { NotificationsService } from '../notifications/scheduling/notifications.service';
import { convertMlToDisplay } from '../../common/utils/units.util';
import { DEFAULT_WATER_GOAL_ML, WATER_REMINDER_TIMES } from './water.constants';
import { CreateWaterLogDto } from './dto/create-water-log.dto';
import {
  WaterHistoryQueryDto,
  WaterHistoryRange,
} from './dto/water-history-query.dto';
import {
  WaterHistoryPointDto,
  WaterHistoryResponseDto,
} from './dto/water-history-response.dto';
import { WaterGoalResponseDto } from './dto/water-goal-response.dto';
import { WaterLogResponseDto } from './dto/water-log-response.dto';
import { WaterTodayResponseDto } from './dto/water-today-response.dto';
import { UpdateWaterGoalDto } from './dto/update-water-goal.dto';
import { WaterGamificationService } from './gamification/water-gamification.service';

interface WaterLogRow {
  id: string;
  clientGeneratedId: string;
  userId: string;
  occurredAt: Date;
  amountMl: number;
  createdAt: Date;
  deletedAt: Date | null;
}

@Injectable()
export class WaterService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
    private readonly gamification: WaterGamificationService,
    private readonly dashboardCache: DashboardCacheService,
  ) {}

  async getGoal(userId: string): Promise<WaterGoalResponseDto> {
    const profile = await this.prisma.userProfile.findUniqueOrThrow({
      where: { userId },
    });
    const goalMl = profile.waterGoalMl ?? DEFAULT_WATER_GOAL_ML;
    const display = convertMlToDisplay(goalMl, profile.unitSystem);
    return {
      goalMl,
      displayValue: display.value,
      displayUnit: display.unit,
    };
  }

  async updateGoal(
    userId: string,
    dto: UpdateWaterGoalDto,
  ): Promise<WaterGoalResponseDto> {
    const profile = await this.prisma.userProfile.update({
      where: { userId },
      data: { waterGoalMl: dto.goalMl },
    });

    await this.ensureDefaultReminders(userId, profile.timezone);
    await this.dashboardCache.invalidateUser(userId);
    const display = convertMlToDisplay(dto.goalMl, profile.unitSystem);
    return {
      goalMl: dto.goalMl,
      displayValue: display.value,
      displayUnit: display.unit,
    };
  }

  async logWater(
    userId: string,
    dto: CreateWaterLogDto,
  ): Promise<WaterLogResponseDto> {
    const profile = await this.prisma.userProfile.findUniqueOrThrow({
      where: { userId },
    });

    const amountMl = this.resolveAmount(dto);
    if (amountMl <= 0 || amountMl > 5000) {
      throw new BadRequestException({
        code: 'INVALID_WATER_AMOUNT',
        message: 'Water amount must be between 1ml and 5000ml per entry.',
      });
    }
    const occurredAt = dto.occurredAt
      ? DateTime.fromISO(dto.occurredAt, { zone: 'utc' })
      : DateTime.utc();
    if (!occurredAt.isValid) {
      throw new BadRequestException({
        code: 'INVALID_DATE',
        message: 'occurredAt must be a valid ISO timestamp.',
      });
    }

    const existing = await this.prisma.waterLog.findUnique({
      where: {
        userId_clientGeneratedId: {
          userId,
          clientGeneratedId: dto.clientGeneratedId,
        },
      },
    });
    if (existing) {
      return this.mapLog(existing as WaterLogRow, profile.unitSystem);
    }

    const row = (await this.prisma.waterLog.create({
      data: {
        userId,
        clientGeneratedId: dto.clientGeneratedId,
        occurredAt: occurredAt.toJSDate(),
        amountMl,
      },
    })) as WaterLogRow;

    await this.refreshWaterState(
      userId,
      profile.timezone,
      profile.waterGoalMl ?? DEFAULT_WATER_GOAL_ML,
    );
    await this.dashboardCache.invalidateUser(userId);
    return this.mapLog(row, profile.unitSystem);
  }

  async deleteWater(userId: string, logId: string): Promise<void> {
    const row = await this.prisma.waterLog.findFirst({
      where: { id: logId, userId, deletedAt: null },
    });
    if (!row) {
      return;
    }

    await this.prisma.waterLog.update({
      where: { id: logId },
      data: { deletedAt: new Date() },
    });

    const profile = await this.prisma.userProfile.findUniqueOrThrow({
      where: { userId },
    });
    await this.refreshWaterState(
      userId,
      profile.timezone,
      profile.waterGoalMl ?? DEFAULT_WATER_GOAL_ML,
    );
    await this.dashboardCache.invalidateUser(userId);
  }

  async getToday(userId: string): Promise<WaterTodayResponseDto> {
    const profile = await this.prisma.userProfile.findUniqueOrThrow({
      where: { userId },
    });
    const goalMl = profile.waterGoalMl ?? DEFAULT_WATER_GOAL_ML;
    const todayKey = DateTime.now().setZone(profile.timezone).toISODate()!;
    const dayTotals = await this.getDayTotals(userId, profile.timezone);
    const todayTotal =
      dayTotals.find((row) => row.dateKey === todayKey)?.totalMl ?? 0;
    const totalDisplay = convertMlToDisplay(todayTotal, profile.unitSystem);
    const goalDisplay = convertMlToDisplay(goalMl, profile.unitSystem);
    const companion = this.gamification.calculateState({
      dayTotals,
      goalMl,
      timezone: profile.timezone,
      currentDayTotalMl: todayTotal,
      now: new Date(),
    });

    return {
      totalMl: todayTotal,
      totalDisplayValue: totalDisplay.value,
      totalDisplayUnit: totalDisplay.unit,
      goalMl,
      goalDisplayValue: goalDisplay.value,
      goalDisplayUnit: goalDisplay.unit,
      percentProgress:
        goalMl > 0 ? Math.min(100, Math.round((todayTotal / goalMl) * 100)) : 0,
      companion,
    };
  }

  async getHistory(
    userId: string,
    query: WaterHistoryQueryDto,
  ): Promise<WaterHistoryResponseDto> {
    const profile = await this.prisma.userProfile.findUniqueOrThrow({
      where: { userId },
    });
    const dayTotals = await this.getDayTotals(userId, profile.timezone);

    const series = this.aggregateHistory(
      dayTotals,
      query.range,
      profile.unitSystem,
      profile.timezone,
    );
    return { range: query.range, series };
  }

  async syncWaterOperation(
    userId: string,
    input: {
      op: 'create' | 'update' | 'upsert' | 'delete';
      clientGeneratedId: string;
      occurredAt: string;
      payload: { amountMl?: number; presetAmountMl?: number };
    },
  ): Promise<WaterLogResponseDto | null> {
    const profile = await this.prisma.userProfile.findUniqueOrThrow({
      where: { userId },
    });

    if (input.op === 'delete') {
      const existing = await this.prisma.waterLog.findUnique({
        where: {
          userId_clientGeneratedId: {
            userId,
            clientGeneratedId: input.clientGeneratedId,
          },
        },
      });
      if (!existing || existing.deletedAt) {
        return existing
          ? this.mapLog(existing as WaterLogRow, profile.unitSystem)
          : null;
      }

      const row = (await this.prisma.waterLog.update({
        where: { id: existing.id },
        data: { deletedAt: new Date(), source: 'sync' },
      })) as WaterLogRow;
      await this.refreshWaterState(
        userId,
        profile.timezone,
        profile.waterGoalMl ?? DEFAULT_WATER_GOAL_ML,
      );
      await this.dashboardCache.invalidateUser(userId);
      return this.mapLog(row, profile.unitSystem);
    }

    const amountMl = input.payload.presetAmountMl ?? input.payload.amountMl;
    if (!amountMl || amountMl <= 0) {
      throw new BadRequestException({
        code: 'INVALID_WATER_AMOUNT',
        message: 'amountMl or presetAmountMl must be a positive integer.',
      });
    }

    const occurredAt = DateTime.fromISO(input.occurredAt, { zone: 'utc' });
    if (!occurredAt.isValid) {
      throw new BadRequestException({
        code: 'INVALID_DATE',
        message: 'occurred_at must be a valid ISO timestamp.',
      });
    }

    const row = (await this.prisma.waterLog.upsert({
      where: {
        userId_clientGeneratedId: {
          userId,
          clientGeneratedId: input.clientGeneratedId,
        },
      },
      create: {
        userId,
        clientGeneratedId: input.clientGeneratedId,
        occurredAt: occurredAt.toJSDate(),
        amountMl,
        source: 'sync',
      },
      update: {
        occurredAt: occurredAt.toJSDate(),
        amountMl,
        deletedAt: null,
        source: 'sync',
      },
    })) as WaterLogRow;

    await this.refreshWaterState(
      userId,
      profile.timezone,
      profile.waterGoalMl ?? DEFAULT_WATER_GOAL_ML,
    );
    await this.dashboardCache.invalidateUser(userId);
    return this.mapLog(row, profile.unitSystem);
  }

  private resolveAmount(dto: CreateWaterLogDto): number {
    const hasPreset = dto.presetAmountMl !== undefined;
    const hasCustom = dto.amountMl !== undefined;
    if (hasPreset === hasCustom) {
      throw new BadRequestException({
        code: 'INVALID_WATER_AMOUNT',
        message: 'Provide either presetAmountMl or amountMl, but not both.',
      });
    }
    return dto.presetAmountMl ?? dto.amountMl!;
  }

  private mapLog(
    row: WaterLogRow,
    unitSystem: UnitSystem,
  ): WaterLogResponseDto {
    const display = convertMlToDisplay(row.amountMl, unitSystem);
    return {
      id: row.id,
      clientGeneratedId: row.clientGeneratedId,
      amountMl: row.amountMl,
      displayValue: display.value,
      displayUnit: display.unit,
      occurredAt: row.occurredAt.toISOString(),
      createdAt: row.createdAt.toISOString(),
    };
  }

  private async ensureDefaultReminders(
    userId: string,
    timezone: string,
  ): Promise<void> {
    const existing = await this.prisma.scheduledNotification.findMany({
      where: { userId, category: 'water_reminder' },
      select: { id: true },
      take: 1,
    });
    if (existing.length > 0) {
      return;
    }

    await Promise.all(
      WATER_REMINDER_TIMES.map((time) =>
        this.notifications.schedule({
          userId,
          category: 'water_reminder',
          referenceId: time,
          recurringLocalTime: { time, timezone },
          payload: { reminderTime: time },
        }),
      ),
    );
  }

  private async refreshWaterState(
    userId: string,
    timezone: string,
    goalMl: number,
  ): Promise<void> {
    const dayTotals = await this.getDayTotals(userId, timezone);
    const companion = this.gamification.calculateState({
      dayTotals,
      goalMl,
      timezone,
      currentDayTotalMl:
        dayTotals.find(
          (row) =>
            row.dateKey === DateTime.now().setZone(timezone).toISODate()!,
        )?.totalMl ?? 0,
      now: new Date(),
    });

    const streakRow = await this.prisma.userStreak.upsert({
      where: { userId_module: { userId, module: 'water' } },
      create: {
        userId,
        module: 'water',
        currentStreak: companion.streak,
        longestStreak: companion.longestStreak,
        lastLoggedDate: dayTotals.length
          ? new Date(`${dayTotals[dayTotals.length - 1].dateKey}T00:00:00.000Z`)
          : null,
        gamificationStage: companion.stage,
      },
      update: {
        currentStreak: companion.streak,
        longestStreak: companion.longestStreak,
        lastLoggedDate: dayTotals.length
          ? new Date(`${dayTotals[dayTotals.length - 1].dateKey}T00:00:00.000Z`)
          : null,
        gamificationStage: companion.stage,
      },
    });

    void streakRow;
  }

  private async getDayTotals(
    userId: string,
    timezone: string,
  ): Promise<Array<{ dateKey: string; totalMl: number }>> {
    const rows = (await this.prisma.waterLog.findMany({
      where: { userId, deletedAt: null },
      orderBy: { occurredAt: 'asc' },
    })) as WaterLogRow[];

    const totals = new Map<string, number>();
    for (const row of rows) {
      const dateKey = DateTime.fromJSDate(row.occurredAt, { zone: 'utc' })
        .setZone(timezone)
        .toISODate()!;
      totals.set(dateKey, (totals.get(dateKey) ?? 0) + row.amountMl);
    }

    return [...totals.entries()].map(([dateKey, totalMl]) => ({
      dateKey,
      totalMl,
    }));
  }

  private aggregateHistory(
    dayTotals: Array<{ dateKey: string; totalMl: number }>,
    range: WaterHistoryRange,
    unitSystem: UnitSystem,
    timezone: string,
  ): WaterHistoryPointDto[] {
    const grouped = new Map<string, number>();

    for (const day of dayTotals) {
      const dayTime = DateTime.fromISO(day.dateKey, { zone: timezone });
      let bucketKey: string;
      if (range === WaterHistoryRange.weekly) {
        bucketKey = dayTime.minus({ days: dayTime.weekday - 1 }).toISODate()!;
      } else if (range === WaterHistoryRange.monthly) {
        bucketKey = dayTime.startOf('month').toISODate()!;
      } else {
        bucketKey = day.dateKey;
      }
      grouped.set(bucketKey, (grouped.get(bucketKey) ?? 0) + day.totalMl);
    }

    return [...grouped.entries()]
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([bucketStart, totalMl]) => {
        const display = convertMlToDisplay(totalMl, unitSystem);
        return {
          bucketStart,
          totalMl,
          displayValue: display.value,
          displayUnit: display.unit,
        };
      });
  }
}
