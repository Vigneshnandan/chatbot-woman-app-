import { DateTime } from 'luxon';
import { predictCycleSummary } from './cycle-prediction.engine';

describe('predictCycleSummary', () => {
  it('falls back to profile defaults and reports low confidence with no logs', () => {
    const summary = predictCycleSummary({
      logs: [],
      timezone: 'UTC',
      windowSize: 6,
      fallbackCycleLengthDays: 28,
      fallbackPeriodLengthDays: 5,
      now: new Date('2026-07-05T00:00:00.000Z'),
    });

    expect(summary.confidence).toBe('low');
    expect(summary.completeCycleCount).toBe(0);
    expect(summary.cycleLengths).toEqual([]);
    expect(summary.averageCycleLengthDays).toBe(28);
    expect(summary.averagePeriodLengthDays).toBe(5);
    expect(summary.nextPeriodStart.toISO()).toBe('2026-08-02T00:00:00.000Z');
    expect(summary.currentCycleStart).toBeNull();
  });

  it('uses the latest completed cycle when only one cycle is logged', () => {
    const summary = predictCycleSummary({
      logs: [
        {
          occurredAt: new Date('2026-06-01T00:00:00.000Z'),
          endDate: new Date('2026-06-05T23:59:59.999Z'),
        },
      ],
      timezone: 'UTC',
      windowSize: 6,
      fallbackCycleLengthDays: 28,
      fallbackPeriodLengthDays: 5,
      now: new Date('2026-07-05T00:00:00.000Z'),
    });

    expect(summary.confidence).toBe('low');
    expect(summary.completeCycleCount).toBe(0);
    expect(summary.averageCycleLengthDays).toBe(28);
    expect(summary.averagePeriodLengthDays).toBe(5);
    expect(summary.nextPeriodStart.toISO()).toBe('2026-06-29T00:00:00.000Z');
    expect(summary.predictedPeriodEnd.toISO()).toBe('2026-07-03T00:00:00.000Z');
  });

  it('uses only the last window of cycle lengths and drops an older outlier', () => {
    const base = DateTime.fromISO('2026-01-01T00:00:00.000Z', { zone: 'utc' });
    const offsets = [0, 60, 88, 116, 144, 172, 200, 228];

    const summary = predictCycleSummary({
      logs: offsets.map((offset) => ({
        occurredAt: base.plus({ days: offset }).toJSDate(),
        endDate: base
          .plus({ days: offset + 4 })
          .endOf('day')
          .toJSDate(),
      })),
      timezone: 'UTC',
      windowSize: 6,
      fallbackCycleLengthDays: 28,
      fallbackPeriodLengthDays: 5,
      now: new Date('2026-07-05T00:00:00.000Z'),
    });

    expect(summary.completeCycleCount).toBe(7);
    expect(summary.confidence).toBe('high');
    expect(summary.cycleLengths[0]).toBe(60);
    expect(summary.averageCycleLengthDays).toBe(28);
    expect(summary.nextPeriodStart.toISO()).toBe('2026-09-14T00:00:00.000Z');
  });
});
