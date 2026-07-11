import { UnitSystem } from '@prisma/client';

export type VolumeUnit = 'ml' | 'L' | 'oz';

export interface VolumeDisplay {
  value: number;
  unit: VolumeUnit;
}

const ML_PER_OUNCE = 29.5735295625;

function roundToOneDecimal(value: number): number {
  return Math.round(value * 10) / 10;
}

export function convertMlToDisplay(
  ml: number,
  unitSystem: UnitSystem,
): VolumeDisplay {
  if (unitSystem === UnitSystem.imperial) {
    return { value: roundToOneDecimal(ml / ML_PER_OUNCE), unit: 'oz' };
  }

  if (ml >= 1000) {
    return { value: roundToOneDecimal(ml / 1000), unit: 'L' };
  }

  return { value: ml, unit: 'ml' };
}

export function formatVolumeDisplay(display: VolumeDisplay): string {
  return `${display.value}${display.unit}`;
}
