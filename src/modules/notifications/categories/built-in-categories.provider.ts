import { Injectable } from '@nestjs/common';
import type { NotificationCategoryDefinition } from './notification-category.interface';

/**
 * The category set named explicitly in the Phase 4 spec. These belong
 * conceptually to modules that don't exist yet (cycles: Phase 5, water:
 * Phase 6, journal/calendar: Phase 8, beauty: Phase 9) — they're defined
 * here, centrally, because the engine is being built before those modules
 * are. Once a module lands, it's free to register additional categories of
 * its own via the same {@link NOTIFICATION_CATEGORIES} extension point
 * rather than editing this list.
 */
@Injectable()
export class BuiltInCategoriesProvider {
  readonly categories: NotificationCategoryDefinition[] = [
    {
      key: 'water_reminder',
      label: 'Water reminder',
      defaultEnabled: true,
      defaultFrequencyMinutes: 120,
      quietHoursPolicy: 'suppress',
    },
    {
      key: 'period_approaching',
      label: 'Period approaching',
      defaultEnabled: true,
      quietHoursPolicy: 'defer',
    },
    {
      key: 'ovulation_window',
      label: 'Ovulation window',
      defaultEnabled: true,
      quietHoursPolicy: 'defer',
    },
    {
      key: 'journal_reminder',
      label: 'Journal reminder',
      defaultEnabled: true,
      quietHoursPolicy: 'suppress',
    },
    {
      key: 'routine_reminder',
      label: 'Routine reminder',
      defaultEnabled: true,
      quietHoursPolicy: 'suppress',
    },
    {
      key: 'repurchase_reminder',
      label: 'Repurchase reminder',
      defaultEnabled: true,
      quietHoursPolicy: 'suppress',
    },
    {
      key: 'custom_event_reminder',
      label: 'Custom event reminder',
      defaultEnabled: true,
      quietHoursPolicy: 'defer',
    },
  ];
}
