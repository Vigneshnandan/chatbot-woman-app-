import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { Job } from 'bullmq';
import { PrismaService } from '../../../infra/prisma/prisma.service';

export interface AccountPurgeJobData {
  userId: string;
}

/**
 * Runs once the account-deletion SLA elapses (Phase 3: `DELETE /users/me`
 * schedules this as a delayed job). Hard-deletes the user row; every other
 * table's `user_id` foreign key is `ON DELETE CASCADE` (see
 * prisma/schema.prisma), so this single statement purges every log entry,
 * refresh token, audit log, etc. across every module in one transaction —
 * a true hard purge, not a soft anonymization pass.
 */
@Processor('account-purge')
export class AccountPurgeProcessor extends WorkerHost {
  private readonly logger = new Logger(AccountPurgeProcessor.name);

  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async process(job: Job<AccountPurgeJobData>): Promise<void> {
    try {
      await this.prisma.user.delete({ where: { id: job.data.userId } });
      this.logger.log(`Purged user ${job.data.userId}.`);
    } catch (err) {
      // Already gone (e.g. a retried job after a prior success) — not a failure.
      if (
        err instanceof Prisma.PrismaClientKnownRequestError &&
        err.code === 'P2025'
      ) {
        this.logger.log(
          `User ${job.data.userId} already purged; nothing to do.`,
        );
        return;
      }
      throw err;
    }
  }
}
