import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import {
  NOTIFICATION_CATEGORIES,
  type NotificationCategoryDefinition,
} from './notification-category.interface';

@Injectable()
export class CategoryRegistryService {
  private readonly byKey: Map<string, NotificationCategoryDefinition>;

  constructor(
    @Inject(NOTIFICATION_CATEGORIES)
    definitions: NotificationCategoryDefinition[],
  ) {
    this.byKey = new Map(definitions.map((def) => [def.key, def]));
  }

  all(): NotificationCategoryDefinition[] {
    return [...this.byKey.values()];
  }

  has(key: string): boolean {
    return this.byKey.has(key);
  }

  /** Throws NotFoundException for an unregistered category — callers should validate before scheduling. */
  getOrThrow(key: string): NotificationCategoryDefinition {
    const def = this.byKey.get(key);
    if (!def) {
      throw new NotFoundException({
        code: 'NOTIFICATION_CATEGORY_NOT_FOUND',
        message: `"${key}" is not a registered notification category.`,
      });
    }
    return def;
  }
}
