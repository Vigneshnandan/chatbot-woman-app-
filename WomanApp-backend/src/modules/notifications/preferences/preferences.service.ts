import { Injectable } from '@nestjs/common';
import type { NotificationPreference, QuietHoursPolicy } from '@prisma/client';
import { PrismaService } from '../../../infra/prisma/prisma.service';
import { CategoryRegistryService } from '../categories/category-registry.service';
import { PreferenceResponseDto } from './dto/preference-response.dto';
import { UpdatePreferenceDto } from './dto/update-preference.dto';

const DEFAULT_QUIET_HOURS_START = '22:00';
const DEFAULT_QUIET_HOURS_END = '07:00';

@Injectable()
export class PreferencesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly categories: CategoryRegistryService,
  ) {}

  /** Every registered category, merged with the user's stored overrides (falling back to category defaults). */
  async listForUser(userId: string): Promise<PreferenceResponseDto[]> {
    const stored = await this.prisma.notificationPreference.findMany({
      where: { userId },
    });
    const storedByCategory = new Map(stored.map((row) => [row.category, row]));

    return this.categories.all().map((def) => {
      const row = storedByCategory.get(def.key);
      return {
        category: def.key,
        label: def.label,
        enabled: row?.enabled ?? def.defaultEnabled,
        frequencyMinutes:
          row?.frequencyMinutes ?? def.defaultFrequencyMinutes ?? null,
        quietHoursStart: row?.quietHoursStart ?? DEFAULT_QUIET_HOURS_START,
        quietHoursEnd: row?.quietHoursEnd ?? DEFAULT_QUIET_HOURS_END,
        quietHoursPolicy: row?.quietHoursPolicy ?? def.quietHoursPolicy,
      };
    });
  }

  async update(
    userId: string,
    dto: UpdatePreferenceDto,
  ): Promise<PreferenceResponseDto> {
    const def = this.categories.getOrThrow(dto.category);

    const row = await this.upsert(userId, def.key, dto);
    return {
      category: def.key,
      label: def.label,
      enabled: row.enabled,
      frequencyMinutes: row.frequencyMinutes,
      quietHoursStart: row.quietHoursStart,
      quietHoursEnd: row.quietHoursEnd,
      quietHoursPolicy: row.quietHoursPolicy,
    };
  }

  /** Effective preference for one category — used by the processor at fire time (always re-read fresh, never trusted from schedule time). */
  async getEffective(
    userId: string,
    category: string,
  ): Promise<{
    enabled: boolean;
    quietHoursStart: string;
    quietHoursEnd: string;
    quietHoursPolicy: QuietHoursPolicy;
  }> {
    const def = this.categories.getOrThrow(category);
    const row = await this.prisma.notificationPreference.findUnique({
      where: { userId_category: { userId, category } },
    });
    return {
      enabled: row?.enabled ?? def.defaultEnabled,
      quietHoursStart: row?.quietHoursStart ?? DEFAULT_QUIET_HOURS_START,
      quietHoursEnd: row?.quietHoursEnd ?? DEFAULT_QUIET_HOURS_END,
      quietHoursPolicy: row?.quietHoursPolicy ?? def.quietHoursPolicy,
    };
  }

  private upsert(
    userId: string,
    category: string,
    dto: UpdatePreferenceDto,
  ): Promise<NotificationPreference> {
    const def = this.categories.getOrThrow(category);
    return this.prisma.notificationPreference.upsert({
      where: { userId_category: { userId, category } },
      create: {
        userId,
        category,
        enabled: dto.enabled ?? def.defaultEnabled,
        frequencyMinutes: dto.frequencyMinutes ?? def.defaultFrequencyMinutes,
        quietHoursStart: dto.quietHoursStart ?? DEFAULT_QUIET_HOURS_START,
        quietHoursEnd: dto.quietHoursEnd ?? DEFAULT_QUIET_HOURS_END,
        quietHoursPolicy: dto.quietHoursPolicy ?? def.quietHoursPolicy,
      },
      update: {
        ...(dto.enabled !== undefined && { enabled: dto.enabled }),
        ...(dto.frequencyMinutes !== undefined && {
          frequencyMinutes: dto.frequencyMinutes,
        }),
        ...(dto.quietHoursStart !== undefined && {
          quietHoursStart: dto.quietHoursStart,
        }),
        ...(dto.quietHoursEnd !== undefined && {
          quietHoursEnd: dto.quietHoursEnd,
        }),
        ...(dto.quietHoursPolicy !== undefined && {
          quietHoursPolicy: dto.quietHoursPolicy,
        }),
      },
    });
  }
}
