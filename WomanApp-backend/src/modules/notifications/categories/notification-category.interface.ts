import type { QuietHoursPolicy } from '@prisma/client';

/**
 * Metadata for one notification category. Modules register these; the
 * engine itself only knows how to schedule/deliver/log against whatever's
 * registered — it has no built-in knowledge of "water" or "period" as concepts.
 */
export interface NotificationCategoryDefinition {
  /** Stable registry key, e.g. "water_reminder". Matches notification_preferences.category. */
  key: string;
  /** Human-readable label for admin/debug surfaces (never shown to end users directly). */
  label: string;
  defaultEnabled: boolean;
  /** Optional default cadence a module may use when first creating a schedule (e.g. water: 120). */
  defaultFrequencyMinutes?: number;
  /** How a notification landing inside quiet hours is handled for this category. */
  quietHoursPolicy: QuietHoursPolicy;
}

/**
 * Multi-binding token: see notifications.module.ts for how category
 * providers are combined into a single array (Nest has no built-in "multi"
 * provider binding — this mirrors the DATA_EXPORTERS pattern from Phase 3).
 * Later phases add their own category provider to that factory's `inject`
 * list as each module (cycles, water, journal, ...) is built.
 */
export const NOTIFICATION_CATEGORIES = Symbol('NOTIFICATION_CATEGORIES');
