import { WaterGamificationService } from './water-gamification.service';

describe('WaterGamificationService', () => {
  const service = new WaterGamificationService();

  it('calculates a streak and milestone progression across consecutive local days', () => {
    const state = service.calculateState({
      dayTotals: [
        { dateKey: '2026-07-01', totalMl: 2200 },
        { dateKey: '2026-07-02', totalMl: 2500 },
        { dateKey: '2026-07-03', totalMl: 2600 },
      ],
      goalMl: 2000,
      timezone: 'Asia/Kolkata',
      currentDayTotalMl: 2600,
      now: new Date('2026-07-03T12:00:00.000Z'),
    });

    expect(state).toMatchObject({
      stage: 'bloom',
      streak: 3,
      longestStreak: 3,
      nextMilestone: 7,
    });
  });

  it("uses the user's timezone when reconstructing local days for the streak state", () => {
    const state = service.calculateState({
      dayTotals: [
        // These local-day buckets were produced from different UTC instants but
        // still count as consecutive days in the user's current timezone.
        { dateKey: '2026-07-10', totalMl: 2000 },
        { dateKey: '2026-07-11', totalMl: 2000 },
      ],
      goalMl: 2000,
      timezone: 'America/Los_Angeles',
      currentDayTotalMl: 2000,
      now: new Date('2026-07-11T20:00:00.000Z'),
    });

    expect(state.streak).toBe(2);
    expect(state.longestStreak).toBe(2);
    expect(state.nextMilestone).toBe(3);
  });
});
