import { Injectable } from '@nestjs/common';
import {
  HealthCheckError,
  HealthIndicator,
  HealthIndicatorResult,
} from '@nestjs/terminus';
import { PrismaService } from '../../infra/prisma/prisma.service';

/** Terminus health indicator that pings Postgres via the shared Prisma client. */
@Injectable()
export class PostgresHealthIndicator extends HealthIndicator {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async isHealthy(key: string): Promise<HealthIndicatorResult> {
    try {
      await this.prisma.ping();
      return this.getStatus(key, true);
    } catch (err) {
      throw new HealthCheckError(
        'Postgres check failed',
        this.getStatus(key, false, { message: (err as Error).message }),
      );
    }
  }
}
