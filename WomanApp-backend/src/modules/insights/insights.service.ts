import { Injectable } from '@nestjs/common';
import { DateTime } from 'luxon';
import { DashboardCacheService } from '../dashboard/dashboard-cache.service';
import { PrismaService } from '../../infra/prisma/prisma.service';
import { INSIGHT_DISCLAIMER } from './insights.constants';

@Injectable()
export class InsightsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly dashboardCache: DashboardCacheService,
  ) {}

  async list(userId: string): Promise<unknown> {
    await this.computeForUser(userId);
    const rows = await this.prisma.insight.findMany({
      where: { userId },
      orderBy: { computedAt: 'desc' },
    });
    return { insights: rows };
  }

  async dashboard(userId: string): Promise<unknown> {
    const rows = await this.prisma.insight.findMany({
      where: { userId },
      orderBy: { computedAt: 'desc' },
      take: 3,
    });
    return { insights: rows };
  }

  async computeForUser(userId: string): Promise<void> {
    const [periods, moods] = await Promise.all([
      this.prisma.periodLog.findMany({
        where: { userId, deletedAt: null },
        orderBy: { occurredAt: 'asc' },
      }),
      this.prisma.moodLog.findMany({
        where: { userId, deletedAt: null },
        orderBy: { occurredAt: 'asc' },
      }),
    ]);
    if (periods.length < 3 || moods.length < 30) {
      return;
    }

    const lutealScores: number[] = [];
    const otherScores: number[] = [];
    for (const mood of moods) {
      const lastPeriod = periods
        .filter((period) => period.occurredAt <= mood.occurredAt)
        .at(-1);
      if (!lastPeriod) {
        continue;
      }
      const cycleDay =
        Math.floor(
          DateTime.fromJSDate(mood.occurredAt).diff(
            DateTime.fromJSDate(lastPeriod.occurredAt),
            'days',
          ).days,
        ) + 1;
      if (cycleDay >= 15 && cycleDay <= 28) {
        lutealScores.push(mood.score);
      } else {
        otherScores.push(mood.score);
      }
    }
    if (lutealScores.length < 5 || otherScores.length < 5) {
      return;
    }

    const lutealAverage = this.average(lutealScores);
    const otherAverage = this.average(otherScores);
    const direction = lutealAverage < otherAverage ? 'lower' : 'higher';
    await this.prisma.insight.upsert({
      where: { userId_type: { userId, type: 'mood_vs_cycle_phase' } },
      create: {
        userId,
        type: 'mood_vs_cycle_phase',
        statement: `You have logged ${direction} mood during the luteal phase across your recent cycles.`,
        evidenceWindow: `${periods.length} cycles, ${moods.length} mood logs`,
        disclaimer: INSIGHT_DISCLAIMER,
      },
      update: {
        statement: `You have logged ${direction} mood during the luteal phase across your recent cycles.`,
        evidenceWindow: `${periods.length} cycles, ${moods.length} mood logs`,
        disclaimer: INSIGHT_DISCLAIMER,
        computedAt: new Date(),
      },
    });
    await this.dashboardCache.invalidateUser(userId);
  }

  private average(values: number[]): number {
    return values.reduce((sum, value) => sum + value, 0) / values.length;
  }
}
