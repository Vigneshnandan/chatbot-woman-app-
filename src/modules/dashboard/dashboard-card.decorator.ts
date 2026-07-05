import { SetMetadata } from '@nestjs/common';

export interface DashboardCardProvider {
  key: string;
  availableFromPhase: number;
  fetchData(userId: string): Promise<unknown>;
}

export interface DashboardCardDefinition {
  key: string;
  availableFromPhase: number;
}

export const DASHBOARD_CARD_METADATA = Symbol('DASHBOARD_CARD_METADATA');

export function DashboardCard(
  definition: DashboardCardDefinition,
): ClassDecorator {
  return SetMetadata(DASHBOARD_CARD_METADATA, definition);
}
