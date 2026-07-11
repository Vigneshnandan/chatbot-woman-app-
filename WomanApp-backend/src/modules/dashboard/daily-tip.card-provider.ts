import { Injectable } from '@nestjs/common';
import { DateTime } from 'luxon';
import { createHash } from 'node:crypto';
import { PrismaService } from '../../infra/prisma/prisma.service';
import { RedisService } from '../../infra/redis/redis.service';
import {
  DashboardCard,
  DashboardCardProvider,
} from './dashboard-card.decorator';

interface DailyTipRow {
  id: string;
  slug: string;
  content: string;
  category: string | null;
}

interface DailyTipCardData {
  tipId: string;
  slug: string;
  content: string;
  category: string | null;
  date: string;
}

const DAILY_TIP_RECENT_LIMIT = 7;
const DAILY_TIP_HISTORY_PREFIX = 'dashboard:daily-tip-history';
const DAILY_TIP_DAY_PREFIX = 'dashboard:daily-tip-day';

@Injectable()
@DashboardCard({ key: 'daily_tip', availableFromPhase: 1 })
export class DailyTipCardProvider implements DashboardCardProvider {
  readonly key = 'daily_tip';
  readonly availableFromPhase = 1;

  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {}

  async fetchData(userId: string): Promise<DailyTipCardData> {
    const profile = await this.prisma.userProfile.findUniqueOrThrow({
      where: { userId },
    });
    const date = DateTime.now().setZone(profile.timezone).toISODate()!;
    const dayKey = `${DAILY_TIP_DAY_PREFIX}:${userId}:${date}`;

    try {
      const cached = await this.redis.connection.get(dayKey);
      if (cached) {
        return JSON.parse(cached) as DailyTipCardData;
      }
    } catch {
      // Fall through to the DB-backed selection path.
    }

    const tips = (await this.prisma.dailyTip.findMany({
      where: { isActive: true },
      orderBy: [{ category: 'asc' }, { slug: 'asc' }],
      select: { id: true, slug: true, content: true, category: true },
    })) as DailyTipRow[];

    if (tips.length === 0) {
      return {
        tipId: '',
        slug: 'no-tip-available',
        content: 'No daily tip is available yet.',
        category: null,
        date,
      };
    }

    let recentIds: string[] = [];
    try {
      recentIds = await this.redis.connection.lrange(
        this.historyKey(userId),
        0,
        DAILY_TIP_RECENT_LIMIT - 1,
      );
    } catch {
      recentIds = [];
    }

    const selected = this.pickTip(userId, date, tips, recentIds);
    const result: DailyTipCardData = {
      tipId: selected.id,
      slug: selected.slug,
      content: selected.content,
      category: selected.category,
      date,
    };

    try {
      await this.redis.connection.set(
        dayKey,
        JSON.stringify(result),
        'EX',
        26 * 60 * 60,
      );
      await this.redis.connection.lpush(this.historyKey(userId), selected.id);
      await this.redis.connection.ltrim(
        this.historyKey(userId),
        0,
        DAILY_TIP_RECENT_LIMIT - 1,
      );
      await this.redis.connection.expire(
        this.historyKey(userId),
        90 * 24 * 60 * 60,
      );
    } catch {
      // Tip selection remains deterministic even without Redis persistence.
    }

    return result;
  }

  private pickTip(
    userId: string,
    date: string,
    tips: DailyTipRow[],
    recentIds: string[],
  ): DailyTipRow {
    const digest = createHash('sha256').update(`${userId}:${date}`).digest();
    const startIndex = digest.readUInt32BE(0) % tips.length;

    for (let offset = 0; offset < tips.length; offset += 1) {
      const candidate = tips[(startIndex + offset) % tips.length];
      if (!recentIds.includes(candidate.id)) {
        return candidate;
      }
    }

    return tips[startIndex];
  }

  private historyKey(userId: string): string {
    return `${DAILY_TIP_HISTORY_PREFIX}:${userId}`;
  }
}
