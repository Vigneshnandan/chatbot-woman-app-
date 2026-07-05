import { ExerciseIntensity } from '@prisma/client';

export const BASE_MET_VALUES: Record<string, number> = {
  walking: 3.5,
  running: 9.8,
  yoga: 2.5,
  cycling: 7.5,
  strength: 5,
  swimming: 8,
};

const INTENSITY_MULTIPLIER: Record<ExerciseIntensity, number> = {
  low: 0.85,
  medium: 1,
  high: 1.2,
};

export function estimateCaloriesBurned(input: {
  type: string;
  intensity: ExerciseIntensity;
  durationMinutes: number;
  weightKg: number;
}): number {
  const met = BASE_MET_VALUES[input.type.toLowerCase()] ?? 4;
  // Calories ~= MET * body weight (kg) * duration (hours). Intensity nudges
  // the base MET because MVP exercise types are manually entered and coarse.
  return Math.round(
    met *
      INTENSITY_MULTIPLIER[input.intensity] *
      input.weightKg *
      (input.durationMinutes / 60),
  );
}
