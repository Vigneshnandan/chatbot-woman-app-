import { Global, Module } from '@nestjs/common';
import { PrismaService } from './prisma.service';

/**
 * Global provider for the shared Prisma client. Exported so every repository
 * (wired up module-by-module in later phases) and the health module can
 * inject {@link PrismaService}.
 */
@Global()
@Module({
  providers: [PrismaService],
  exports: [PrismaService],
})
export class PrismaModule {}
