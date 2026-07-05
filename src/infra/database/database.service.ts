import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Pool } from 'pg';

/**
 * Thin wrapper around a `pg` connection pool.
 *
 * Phase 1 only needs raw connectivity (for the readiness probe) — the full
 * ORM/repository layer lands in Phase 2. Keeping a single shared Pool here
 * means the readiness check exercises the same connection path the app will
 * later use, and the pool is created lazily so the process can still boot for
 * `--help`/CLI-style invocations that never touch the DB.
 */
@Injectable()
export class DatabaseService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(DatabaseService.name);
  private pool?: Pool;

  constructor(private readonly config: ConfigService) {}

  get connection(): Pool {
    if (!this.pool) {
      this.pool = new Pool({
        connectionString: this.config.getOrThrow<string>('database.url'),
        // Conservative defaults for a stateless API pod; tune per deploy.
        max: 10,
        idleTimeoutMillis: 30_000,
        connectionTimeoutMillis: 5_000,
      });
      this.pool.on('error', (err) =>
        this.logger.error(`Idle Postgres client error: ${err.message}`),
      );
    }
    return this.pool;
  }

  async onModuleInit(): Promise<void> {
    // Warm the pool and fail fast if the DB is unreachable at boot in a way
    // that is visible in logs (readiness probe reports the ongoing status).
    try {
      await this.ping();
      this.logger.log('Postgres connection established.');
    } catch (err) {
      this.logger.warn(
        `Postgres not reachable at boot: ${(err as Error).message}. ` +
          'Readiness probe will report NOT ready until it recovers.',
      );
    }
  }

  /** Lightweight round-trip used by the readiness health indicator. */
  async ping(): Promise<void> {
    await this.connection.query('SELECT 1');
  }

  async onModuleDestroy(): Promise<void> {
    if (this.pool) {
      await this.pool.end();
      this.logger.log('Postgres pool closed.');
    }
  }
}
