import { Global, Module } from '@nestjs/common';
import { DatabaseService } from './database.service';

/**
 * Global provider for the shared Postgres pool. Exported so future data-access
 * modules (Phase 2+) and the health module can inject {@link DatabaseService}.
 */
@Global()
@Module({
  providers: [DatabaseService],
  exports: [DatabaseService],
})
export class DatabaseModule {}
