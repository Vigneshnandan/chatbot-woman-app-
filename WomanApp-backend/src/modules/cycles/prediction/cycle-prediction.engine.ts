import { DateTime } from 'luxon';
import { CYCLE_PREDICTION_DISCLAIMER } from '../cycles.constants';

export interface CycleLogAnchor {
  occurredAt: Date;
  endDate: Date | null;
}

export interface CyclePredictionInput {
  logs: CycleLogAnchor[];
  timezone: string;
  windowSize: number;
  fallbackCycleLengthDays: number;
  fallbackPeriodLengthDays: number;
  now?: Date;
}

export interface CyclePredictionSummary {
  confidence: 'low' | 'medium' | 'high';
  disclaimer: string;
  completeCycleCount: number;
  cycleLengths: number[];
  averageCycleLengthDays: number;
  averagePeriodLengthDays: number;
  nextPeriodStart: DateTime;
  predictedPeriodEnd: DateTime;
  ovulationDay: DateTime;
  fertileWindowStart: DateTime;
  fertileWindowEnd: DateTime;
  currentCycleStart: DateTime | null;
}

function toLocalDay(instant: Date, timezone: string): DateTime {
  return DateTime.fromJSDate(instant, { zone: 'utc' })
    .setZone(timezone)
    .startOf('day');
}

function average(values: number[]): number {
  if (values.length === 0) {
    return 0;
  }
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function roundToPositiveDay(value: number): number {
  return Math.max(1, Math.round(value));
}

export function predictCycleSummary(
  input: CyclePredictionInput,
): CyclePredictionSummary {
  const sortedLogs = [...input.logs].sort(
    (left, right) => left.occurredAt.getTime() - right.occurredAt.getTime(),
  );

  const localStarts = sortedLogs.map((log) =>
    toLocalDay(log.occurredAt, input.timezone),
  );
  const cycleLengths = localStarts
    .slice(1)
    .map((start, index) =>
      Math.max(1, Math.round(start.diff(localStarts[index], 'days').days)),
    );

  const completeCycleCount = cycleLengths.length;
  const windowedLengths = cycleLengths.slice(-input.windowSize);
  const averageCycleLengthDays = roundToPositiveDay(
    windowedLengths.length > 0
      ? average(windowedLengths)
      : input.fallbackCycleLengthDays,
  );

  const periodLengths = sortedLogs
    .filter((log) => log.endDate)
    .map((log) =>
      Math.max(
        1,
        Math.round(
          toLocalDay(log.endDate!, input.timezone).diff(
            toLocalDay(log.occurredAt, input.timezone),
            'days',
          ).days + 1,
        ),
      ),
    );
  const averagePeriodLengthDays = roundToPositiveDay(
    periodLengths.length > 0
      ? average(periodLengths)
      : input.fallbackPeriodLengthDays,
  );

  const currentCycleStart =
    localStarts.length > 0 ? localStarts[localStarts.length - 1] : null;
  const referenceStart =
    currentCycleStart ??
    DateTime.fromJSDate(input.now ?? new Date(), { zone: 'utc' })
      .setZone(input.timezone)
      .startOf('day');

  const nextPeriodStart = referenceStart.plus({ days: averageCycleLengthDays });
  const predictedPeriodEnd = nextPeriodStart.plus({
    days: averagePeriodLengthDays - 1,
  });
  const ovulationDay = nextPeriodStart.minus({ days: 14 });
  const fertileWindowStart = ovulationDay.minus({ days: 5 });
  const fertileWindowEnd = ovulationDay.plus({ days: 1 });

  const confidence: CyclePredictionSummary['confidence'] =
    completeCycleCount < 2 ? 'low' : completeCycleCount < 4 ? 'medium' : 'high';

  return {
    confidence,
    disclaimer: CYCLE_PREDICTION_DISCLAIMER,
    completeCycleCount,
    cycleLengths,
    averageCycleLengthDays,
    averagePeriodLengthDays,
    nextPeriodStart,
    predictedPeriodEnd,
    ovulationDay,
    fertileWindowStart,
    fertileWindowEnd,
    currentCycleStart,
  };
}
