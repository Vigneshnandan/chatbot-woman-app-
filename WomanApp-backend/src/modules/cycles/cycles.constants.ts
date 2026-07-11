export const CYCLE_SYMPTOM_TAGS = [
  'cramps',
  'headache',
  'bloating',
  'acne',
  'tender_breasts',
  'fatigue',
  'cravings',
  'back_pain',
  'nausea',
  'diarrhea',
  'constipation',
  'mood_swings',
] as const;

export const CYCLE_SYMPTOM_TAG_SET = new Set<string>(CYCLE_SYMPTOM_TAGS);

export type CycleSymptomTag = (typeof CYCLE_SYMPTOM_TAGS)[number];

export const CYCLE_PREDICTION_DISCLAIMER =
  'Estimates only, not medical diagnoses.';
