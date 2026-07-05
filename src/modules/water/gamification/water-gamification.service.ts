import { Injectable } from '@nestjs/common';
import { DateTime } from 'luxon';
import { WATER_STREAK_MILESTONES } from '../water.constants';

export interface WaterDayTotal {
  dateKey: string;
  totalMl: number;
}

export interface WaterCompanionState {
  stage: 'seed' | 'sprout' | 'bud' | 'bloom';
  streak: number;
  longestStreak: number;
  nextMilestone: number | null;
}

@Injectable()
export class WaterGamificationService {
  calculateState(input: {
    dayTotals: WaterDayTotal[];
    goalMl: number;
    timezone: string;
    currentDayTotalMl?: number;
    now?: Date;
  }): WaterCompanionState {
    const sorted = [...input.dayTotals].sort((left, right) =>
      left.dateKey.localeCompare(right.dateKey),
    );
    const qualifiedDays = sorted
      .filter((row) => row.totalMl >= input.goalMl)
      .map((row) => row.dateKey);

    let currentStreak = 0;
    let longestStreak = 0;
    let run = 0;
    let previousDay: DateTime | null = null;

    for (const dayKey of qualifiedDays) {
      const current = DateTime.fromISO(dayKey, {
        zone: input.timezone,
      }).startOf('day');
      if (!current.isValid) {
        continue;
      }

      if (previousDay && current.diff(previousDay, 'days').days === 1) {
        run += 1;
      } else {
        run = 1;
      }
      previousDay = current;
      longestStreak = Math.max(longestStreak, run);
    }

    currentStreak = run;

    const latestDay = sorted.length
      ? DateTime.fromISO(sorted[sorted.length - 1].dateKey, {
          zone: input.timezone,
        }).startOf('day')
      : null;
    const nowLocal = DateTime.fromJSDate(input.now ?? new Date(), {
      zone: 'utc',
    })
      .setZone(input.timezone)
      .startOf('day');

    if (latestDay && nowLocal > latestDay) {
      // If the current local day has no qualifying log yet, preserve the last
      // completed streak rather than zeroing it out mid-day.
      currentStreak = run;
    }

    const progressStage = (
      percentProgress: number,
    ): WaterCompanionState['stage'] => {
      if (percentProgress >= 100 || currentStreak >= 14) return 'bloom';
      if (percentProgress >= 50 || currentStreak >= 7) return 'bud';
      if (percentProgress >= 25 || currentStreak >= 3) return 'sprout';
      return 'seed';
    };

    const stage = progressStage(
      input.goalMl > 0
        ? ((input.currentDayTotalMl ??
            sorted[sorted.length - 1]?.totalMl ??
            0) /
            input.goalMl) *
            100
        : 0,
    );

    const nextMilestone =
      WATER_STREAK_MILESTONES.find((milestone) => milestone > currentStreak) ??
      null;

    return {
      stage,
      streak: currentStreak,
      longestStreak,
      nextMilestone,
    };
  }
}
