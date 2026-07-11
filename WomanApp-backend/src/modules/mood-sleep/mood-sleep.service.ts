import { BadRequestException, Injectable } from '@nestjs/common';
import { MoodLog, SleepLog } from '@prisma/client';
import { DateTime } from 'luxon';
import { DashboardCacheService } from '../dashboard/dashboard-cache.service';
import { PrismaService } from '../../infra/prisma/prisma.service';
import { HistoryQueryDto } from './dto/history-query.dto';
import {
  CreateMoodLogDto,
  MoodHistoryResponseDto,
  MoodLogResponseDto,
} from './dto/mood.dto';
import { CreateSymptomLogDto } from './dto/symptom.dto';
import {
  CreateSleepLogDto,
  SleepHistoryResponseDto,
  SleepLogResponseDto,
} from './dto/sleep.dto';

@Injectable()
export class MoodSleepService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly dashboardCache: DashboardCacheService,
  ) {}

  async logMood(
    userId: string,
    dto: CreateMoodLogDto,
  ): Promise<MoodLogResponseDto> {
    const existing = await this.prisma.moodLog.findUnique({
      where: {
        userId_clientGeneratedId: {
          userId,
          clientGeneratedId: dto.clientGeneratedId,
        },
      },
    });
    if (existing) {
      return this.mapMood(existing);
    }

    const occurredAt = this.parseInstant(dto.occurredAt, 'occurredAt');
    const tags = [
      ...new Set([
        ...(dto.tags ?? []),
        ...(dto.emoji ? [`emoji:${dto.emoji}`] : []),
      ]),
    ];
    const row = await this.prisma.moodLog.create({
      data: {
        userId,
        clientGeneratedId: dto.clientGeneratedId,
        occurredAt,
        score: dto.score,
        tags,
      },
    });
    await this.dashboardCache.invalidateUser(userId);
    return this.mapMood(row);
  }

  async logSleep(
    userId: string,
    dto: CreateSleepLogDto,
  ): Promise<SleepLogResponseDto> {
    const existing = await this.prisma.sleepLog.findUnique({
      where: {
        userId_clientGeneratedId: {
          userId,
          clientGeneratedId: dto.clientGeneratedId,
        },
      },
    });
    if (existing) {
      return this.mapSleep(existing);
    }

    const bedtime = this.parseInstant(dto.bedtime, 'bedtime');
    const wakeTime = this.parseInstant(dto.wakeTime, 'wakeTime');
    if (wakeTime <= bedtime) {
      throw new BadRequestException({
        code: 'INVALID_SLEEP_RANGE',
        message: 'wakeTime must be after bedtime.',
      });
    }

    const durationMinutes = Math.round(
      (wakeTime.getTime() - bedtime.getTime()) / 60_000,
    );
    const row = await this.prisma.sleepLog.create({
      data: {
        userId,
        clientGeneratedId: dto.clientGeneratedId,
        occurredAt: bedtime,
        bedtime,
        wakeTime,
        quality: dto.quality,
        durationMinutes,
      },
    });
    await this.dashboardCache.invalidateUser(userId);
    return this.mapSleep(row);
  }

  async logSymptom(
    userId: string,
    dto: CreateSymptomLogDto,
  ): Promise<{ id: string; tags: string[]; occurredAt: string }> {
    const existing = await this.prisma.symptomLog.findUnique({
      where: {
        userId_clientGeneratedId: {
          userId,
          clientGeneratedId: dto.clientGeneratedId,
        },
      },
    });
    if (existing) {
      return {
        id: existing.id,
        tags: existing.tags,
        occurredAt: existing.occurredAt.toISOString(),
      };
    }

    const occurredAt = dto.occurredAt
      ? this.parseInstant(dto.occurredAt, 'occurredAt')
      : new Date();
    const row = await this.prisma.symptomLog.create({
      data: {
        userId,
        clientGeneratedId: dto.clientGeneratedId,
        occurredAt,
        tags: dto.tags,
      },
    });
    await this.dashboardCache.invalidateUser(userId);
    return {
      id: row.id,
      tags: row.tags,
      occurredAt: row.occurredAt.toISOString(),
    };
  }

  async moodHistory(
    userId: string,
    query: HistoryQueryDto,
  ): Promise<MoodHistoryResponseDto> {
    const profile = await this.prisma.userProfile.findUniqueOrThrow({
      where: { userId },
    });
    const rows = await this.prisma.moodLog.findMany({
      where: {
        userId,
        deletedAt: null,
        occurredAt: {
          gte: query.from ? this.parseInstant(query.from, 'from') : undefined,
          lte: query.to ? this.parseInstant(query.to, 'to') : undefined,
        },
      },
      orderBy: { occurredAt: 'asc' },
    });
    const buckets = new Map<string, { sum: number; count: number }>();
    for (const row of rows) {
      const date = DateTime.fromJSDate(row.occurredAt, { zone: 'utc' })
        .setZone(profile.timezone)
        .toISODate()!;
      const bucket = buckets.get(date) ?? { sum: 0, count: 0 };
      bucket.sum += row.score;
      bucket.count += 1;
      buckets.set(date, bucket);
    }
    return {
      series: [...buckets.entries()].map(([date, bucket]) => ({
        date,
        averageScore: Number((bucket.sum / bucket.count).toFixed(2)),
        entries: bucket.count,
      })),
    };
  }

  async sleepHistory(
    userId: string,
    query: HistoryQueryDto,
  ): Promise<SleepHistoryResponseDto> {
    const profile = await this.prisma.userProfile.findUniqueOrThrow({
      where: { userId },
    });
    const rows = await this.prisma.sleepLog.findMany({
      where: {
        userId,
        deletedAt: null,
        occurredAt: {
          gte: query.from ? this.parseInstant(query.from, 'from') : undefined,
          lte: query.to ? this.parseInstant(query.to, 'to') : undefined,
        },
      },
      orderBy: { occurredAt: 'asc' },
    });
    return {
      series: rows.map((row) => ({
        date: DateTime.fromJSDate(row.bedtime, { zone: 'utc' })
          .setZone(profile.timezone)
          .toISODate()!,
        durationMinutes: row.durationMinutes ?? 0,
        quality: row.quality,
      })),
    };
  }

  async getMoodToday(userId: string): Promise<unknown> {
    const profile = await this.prisma.userProfile.findUniqueOrThrow({
      where: { userId },
    });
    const start = DateTime.now().setZone(profile.timezone).startOf('day');
    const end = start.endOf('day');
    const rows = await this.prisma.moodLog.findMany({
      where: {
        userId,
        deletedAt: null,
        occurredAt: {
          gte: start.toUTC().toJSDate(),
          lte: end.toUTC().toJSDate(),
        },
      },
      orderBy: { occurredAt: 'desc' },
    });
    return {
      latest: rows[0] ? this.mapMood(rows[0]) : null,
      averageScore:
        rows.length > 0
          ? Number(
              (
                rows.reduce((sum, row) => sum + row.score, 0) / rows.length
              ).toFixed(2),
            )
          : null,
      entries: rows.length,
    };
  }

  async getSleepLastNight(userId: string): Promise<unknown> {
    const row = await this.prisma.sleepLog.findFirst({
      where: { userId, deletedAt: null },
      orderBy: { bedtime: 'desc' },
    });
    return { latest: row ? this.mapSleep(row) : null };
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

  private mapMood(row: MoodLog): MoodLogResponseDto {
    const emojiTag = row.tags.find((tag) => tag.startsWith('emoji:'));
    return {
      id: row.id,
      clientGeneratedId: row.clientGeneratedId,
      occurredAt: row.occurredAt.toISOString(),
      score: row.score,
      emoji: emojiTag ? emojiTag.slice('emoji:'.length) : null,
      tags: row.tags.filter((tag) => !tag.startsWith('emoji:')),
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  private mapSleep(row: SleepLog): SleepLogResponseDto {
    return {
      id: row.id,
      clientGeneratedId: row.clientGeneratedId,
      bedtime: row.bedtime.toISOString(),
      wakeTime: row.wakeTime.toISOString(),
      quality: row.quality,
      durationMinutes: row.durationMinutes ?? 0,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }
}
