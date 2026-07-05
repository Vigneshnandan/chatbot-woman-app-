import { Injectable } from '@nestjs/common';
import {
  HealthCheckError,
  HealthIndicator,
  HealthIndicatorResult,
} from '@nestjs/terminus';
import { DatabaseService } from '../../infra/database/database.service';

/** Terminus health indicator that pings Postgres via the shared pool. */
@Injectable()
export class PostgresHealthIndicator extends HealthIndicator {
  constructor(private readonly database: DatabaseService) {
    super();
  }

  async isHealthy(key: string): Promise<HealthIndicatorResult> {
    try {
      await this.database.ping();
      return this.getStatus(key, true);
    } catch (err) {
      throw new HealthCheckError(
        'Postgres check failed',
        this.getStatus(key, false, { message: (err as Error).message }),
      );
    }
  }
}
