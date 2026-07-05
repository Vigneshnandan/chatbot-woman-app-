import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Inject, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { Job } from 'bullmq';
import { PrismaService } from '../../../infra/prisma/prisma.service';
import {
  JOURNAL_STORAGE,
  type JournalStorage,
} from '../../journal/storage/journal-storage.interface';

export interface AccountPurgeJobData {
  userId: string;
}

/**
 * Runs once the account-deletion SLA elapses (Phase 3: `DELETE /users/me`
 * schedules this as a delayed job).
 *
 * Object storage attachments (journal photos) are deleted first, since
 * `photoKey` is the only reference to them and it disappears the moment the
 * DB row is gone. Notification tokens (`device_tokens`, `push_subscriptions`)
 * need no special handling — their `user_id` FK is `ON DELETE CASCADE` like
 * every other table's, so the final `user.delete()` purges them along with
 * every log entry, refresh token, and audit log across every module in one
 * statement — a true hard purge, not a soft anonymization pass.
 */
@Processor('account-purge')
export class AccountPurgeProcessor extends WorkerHost {
  private readonly logger = new Logger(AccountPurgeProcessor.name);

  constructor(
    private readonly prisma: PrismaService,
    @Inject(JOURNAL_STORAGE) private readonly journalStorage: JournalStorage,
  ) {
    super();
  }

  async process(job: Job<AccountPurgeJobData>): Promise<void> {
    const { userId } = job.data;

    const entriesWithPhotos = await this.prisma.journalEntry.findMany({
      where: { userId, photoKey: { not: null } },
      select: { photoKey: true },
    });
    for (const entry of entriesWithPhotos) {
      // Best-effort by contract (see JournalStorage.deletePhoto) — never
      // throws, so a missing/already-gone file can't block the purge.
      await this.journalStorage.deletePhoto(entry.photoKey!);
    }

    try {
      await this.prisma.user.delete({ where: { id: userId } });
      this.logger.log(
        `Purged user ${userId} (${entriesWithPhotos.length} photo attachment(s) removed).`,
      );
    } catch (err) {
      // Already gone (e.g. a retried job after a prior success) — not a failure.
      if (
        err instanceof Prisma.PrismaClientKnownRequestError &&
        err.code === 'P2025'
      ) {
        this.logger.log(`User ${userId} already purged; nothing to do.`);
        return;
      }
      throw err;
    }
  }
}
