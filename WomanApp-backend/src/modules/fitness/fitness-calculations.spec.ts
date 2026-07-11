import { estimateCaloriesBurned } from './fitness-calculations';

describe('fitness calculations', () => {
  it('estimates calories with MET values and intensity', () => {
    expect(
      estimateCaloriesBurned({
        type: 'running',
        intensity: 'medium',
        durationMinutes: 30,
        weightKg: 70,
      }),
    ).toBe(343);
    expect(
      estimateCaloriesBurned({
        type: 'walking',
        intensity: 'high',
        durationMinutes: 60,
        weightKg: 70,
      }),
    ).toBe(294);
  });
});
