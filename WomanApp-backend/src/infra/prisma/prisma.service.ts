import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { PrismaClient } from '@prisma/client';

/**
 * Shared Prisma client for the whole app — the concrete implementation of the
 * "common time-series data layer" (see prisma/schema.prisma for the full
 * unified schema).
 *
 * Connection is established eagerly at boot but failures are logged rather
 * than thrown, so the process still starts under graceful degradation; the
 * readiness probe (`ping`) reports the ongoing status, and Prisma transparently
 * retries the underlying connection on the next query.
 */
@Injectable()
export class PrismaService
  extends PrismaClient
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(PrismaService.name);

  async onModuleInit(): Promise<void> {
    try {
      await this.$connect();
      this.logger.log('Prisma connected to Postgres.');
    } catch (err) {
      this.logger.warn(
        `Postgres not reachable at boot: ${(err as Error).message}. ` +
          'Readiness probe will report NOT ready until it recovers.',
      );
    }
  }

  /** Lightweight round-trip used by the readiness health indicator. */
  async ping(): Promise<void> {
    await this.$queryRaw`SELECT 1`;
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
    this.logger.log('Prisma disconnected.');
  }
}
