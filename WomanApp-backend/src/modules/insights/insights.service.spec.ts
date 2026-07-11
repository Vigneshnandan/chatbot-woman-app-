import { InsightsService } from './insights.service';

/**
 * Unit tests for the mood-vs-cycle-phase correlation — the "insight math"
 * Phase 10 explicitly calls out for coverage. Reaching this logic through
 * the e2e suite alone would require seeding 3+ real cycles and 30+ real
 * mood logs through the full HTTP stack just to exercise a threshold
 * branch; a focused mock-based unit test (mirroring the pattern in
 * `auth.service.spec.ts`) verifies the actual classification/averaging
 * logic directly and cheaply, including edge cases an e2e fixture would
 * rarely happen to hit (exact luteal-window boundaries, both "not enough
 * data yet" gates).
 */
describe('InsightsService — mood vs cycle phase correlation', () => {
  const day = (n: number) => new Date(Date.UTC(2026, 0, n));

  function buildService(overrides: {
    periods?: { occurredAt: Date }[];
    moods?: { occurredAt: Date; score: number }[];
  }) {
    const prisma = {
      periodLog: {
        findMany: jest.fn().mockResolvedValue(overrides.periods ?? []),
      },
      moodLog: { findMany: jest.fn().mockResolvedValue(overrides.moods ?? []) },
      insight: { upsert: jest.fn().mockResolvedValue(undefined) },
    };
    const dashboardCache = {
      invalidateUser: jest.fn().mockResolvedValue(undefined),
    };
    const service = new InsightsService(
      prisma as never,
      dashboardCache as never,
    );
    return { service, prisma, dashboardCache };
  }

  /** cycleDay = floor(days since the most recent period start) + 1; luteal = day 15-28. */
  function moodOnCycleDay(periodStart: Date, cycleDay: number, score: number) {
    return {
      occurredAt: new Date(periodStart.getTime() + (cycleDay - 1) * 86_400_000),
      score,
    };
  }

  const threePeriods = [
    { occurredAt: day(1) },
    { occurredAt: day(29) },
    { occurredAt: day(57) },
  ];

  it('computes nothing with fewer than 3 logged cycles', async () => {
    const { service, prisma } = buildService({
      periods: [{ occurredAt: day(1) }, { occurredAt: day(29) }],
      moods: Array.from({ length: 40 }, (_, i) => ({
        occurredAt: day(2 + i),
        score: 3,
      })),
    });
    await service.computeForUser('user-1');
    expect(prisma.insight.upsert).not.toHaveBeenCalled();
  });

  it('computes nothing with fewer than 30 logged mood entries', async () => {
    const { service, prisma } = buildService({
      periods: threePeriods,
      moods: Array.from({ length: 10 }, (_, i) => ({
        occurredAt: day(30 + i),
        score: 3,
      })),
    });
    await service.computeForUser('user-1');
    expect(prisma.insight.upsert).not.toHaveBeenCalled();
  });

  it('computes nothing when one phase bucket has fewer than 5 scores, even with enough total data', async () => {
    // 30 moods, but every single one lands in the follicular window (day 1-14)
    // relative to the second period (day 29) — luteal bucket stays empty.
    const moods = Array.from({ length: 30 }, (_, i) =>
      moodOnCycleDay(day(29), (i % 10) + 1, 3),
    );
    const { service, prisma } = buildService({ periods: threePeriods, moods });
    await service.computeForUser('user-1');
    expect(prisma.insight.upsert).not.toHaveBeenCalled();
  });

  it('classifies day 14 as follicular/other and day 15 as luteal (exact boundary)', async () => {
    const moods = [
      // 15 moods at cycle day 14 (other), scored high.
      ...Array.from({ length: 15 }, () => moodOnCycleDay(day(29), 14, 5)),
      // 15 moods at cycle day 15 (luteal), scored low.
      ...Array.from({ length: 15 }, () => moodOnCycleDay(day(29), 15, 1)),
    ];
    const { service, prisma } = buildService({ periods: threePeriods, moods });
    await service.computeForUser('user-1');

    expect(prisma.insight.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({
          type: 'mood_vs_cycle_phase',
          statement: expect.stringContaining('lower'),
        }),
      }),
    );
  });

  it('reports "higher" when the luteal average exceeds the follicular average', async () => {
    const moods = [
      ...Array.from({ length: 15 }, () => moodOnCycleDay(day(29), 5, 1)), // other, low
      ...Array.from({ length: 15 }, () => moodOnCycleDay(day(29), 20, 5)), // luteal, high
    ];
    const { service, prisma, dashboardCache } = buildService({
      periods: threePeriods,
      moods,
    });
    await service.computeForUser('user-1');

    expect(prisma.insight.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          userId_type: { userId: 'user-1', type: 'mood_vs_cycle_phase' },
        },
        create: expect.objectContaining({
          statement: expect.stringContaining('higher'),
          evidenceWindow: '3 cycles, 30 mood logs',
        }),
      }),
    );
    // Dashboard's cached card must be invalidated so the new insight appears promptly.
    expect(dashboardCache.invalidateUser).toHaveBeenCalledWith('user-1');
  });

  it('ignores a mood logged before any period exists', async () => {
    const moods = [
      // One mood before the first period — has no "last period" and must be skipped, not crash.
      { occurredAt: day(0), score: 3 },
      ...Array.from({ length: 15 }, () => moodOnCycleDay(day(29), 5, 1)),
      ...Array.from({ length: 15 }, () => moodOnCycleDay(day(29), 20, 5)),
    ];
    const { service, prisma } = buildService({ periods: threePeriods, moods });
    await expect(service.computeForUser('user-1')).resolves.not.toThrow();
    expect(prisma.insight.upsert).toHaveBeenCalled();
  });
});
