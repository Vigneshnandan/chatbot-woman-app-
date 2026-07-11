import { Injectable } from '@nestjs/common';
import { RedisService } from '../../infra/redis/redis.service';
import { DashboardResponseDto } from './dto/dashboard-response.dto';

const DASHBOARD_CACHE_PREFIX = 'dashboard:state';
const DASHBOARD_CACHE_TTL_SECONDS = 45;

@Injectable()
export class DashboardCacheService {
  constructor(private readonly redis: RedisService) {}

  async get(userId: string): Promise<DashboardResponseDto | null> {
    try {
      const raw = await this.redis.connection.get(this.key(userId));
      return raw ? (JSON.parse(raw) as DashboardResponseDto) : null;
    } catch {
      return null;
    }
  }

  async set(userId: string, value: DashboardResponseDto): Promise<void> {
    try {
      await this.redis.connection.set(
        this.key(userId),
        JSON.stringify(value),
        'EX',
        DASHBOARD_CACHE_TTL_SECONDS,
      );
    } catch {
      // Cache is best-effort only.
    }
  }

  async invalidateUser(userId: string): Promise<void> {
    try {
      await this.redis.connection.del(this.key(userId));
    } catch {
      // Cache is best-effort only.
    }
  }

  private key(userId: string): string {
    return `${DASHBOARD_CACHE_PREFIX}:${userId}`;
  }
}
