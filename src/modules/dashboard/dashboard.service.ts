import { Injectable } from '@nestjs/common';
import { DiscoveryService, Reflector } from '@nestjs/core';
import {
  DASHBOARD_CARD_METADATA,
  DashboardCardDefinition,
  DashboardCardProvider,
} from './dashboard-card.decorator';
import { DashboardCacheService } from './dashboard-cache.service';
import {
  DashboardCardErrorDto,
  DashboardCardResponseDto,
  DashboardResponseDto,
} from './dto/dashboard-response.dto';

@Injectable()
export class DashboardService {
  constructor(
    private readonly discovery: DiscoveryService,
    private readonly reflector: Reflector,
    private readonly cache: DashboardCacheService,
  ) {}

  async getDashboard(userId: string): Promise<DashboardResponseDto> {
    const cached = await this.cache.get(userId);
    if (cached) {
      return cached;
    }

    const providers = this.discoverProviders();
    const results = await Promise.allSettled(
      providers.map(async (provider) => ({
        key: provider.key,
        availableFromPhase: provider.availableFromPhase,
        data: await provider.fetchData(userId),
      })),
    );

    const cards: DashboardCardResponseDto[] = results
      .map((result, index) => {
        const provider = providers[index];
        if (result.status === 'fulfilled') {
          return {
            key: result.value.key,
            availableFromPhase: result.value.availableFromPhase,
            data: result.value.data as Record<string, unknown>,
            error: null,
          } satisfies DashboardCardResponseDto;
        }

        return {
          key: provider.key,
          availableFromPhase: provider.availableFromPhase,
          data: null,
          error: {
            code: 'DASHBOARD_CARD_UNAVAILABLE',
            message: 'This card could not be loaded right now.',
          } satisfies DashboardCardErrorDto,
        } satisfies DashboardCardResponseDto;
      })
      .sort((left, right) => left.key.localeCompare(right.key));

    const response: DashboardResponseDto = {
      generatedAt: new Date().toISOString(),
      cards,
    };

    await this.cache.set(userId, response);
    return response;
  }

  private discoverProviders(): DashboardCardProvider[] {
    return this.discovery
      .getProviders()
      .map((wrapper) => {
        if (!wrapper.instance || !wrapper.metatype) {
          return null;
        }

        const definition = this.reflector.get<DashboardCardDefinition>(
          DASHBOARD_CARD_METADATA,
          wrapper.metatype,
        );
        if (!definition) {
          return null;
        }

        const instance = wrapper.instance as DashboardCardProvider;
        return {
          key: definition.key,
          availableFromPhase: definition.availableFromPhase,
          fetchData: instance.fetchData.bind(instance),
        } satisfies DashboardCardProvider;
      })
      .filter(
        (provider): provider is DashboardCardProvider => provider !== null,
      )
      .sort((left, right) => left.key.localeCompare(right.key));
  }
}
