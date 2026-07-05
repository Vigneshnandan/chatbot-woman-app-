import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../infra/prisma/prisma.service';
import { JournalLockService } from '../../journal/journal-lock.service';
import type {
  DataExportContext,
  DataExporter,
} from './data-exporter.interface';

/**
 * Journal entries are protected by a PIN/biometric unlock token even for the
 * account owner (Phase 8's journal lock). A full data export must not become
 * a bypass route for that protection — see `GET /users/me/export`'s
 * `x-journal-unlock-token` header, threaded through here via `context`.
 * Without a valid, currently-unexpired unlock token, entry content is
 * omitted (not the whole export — every other section still exports fine).
 */
@Injectable()
export class JournalDataExporter implements DataExporter {
  readonly key = 'journal';

  constructor(
    private readonly prisma: PrismaService,
    private readonly locks: JournalLockService,
  ) {}

  async exportForUser(
    userId: string,
    context?: DataExportContext,
  ): Promise<unknown> {
    try {
      await this.locks.assertUnlocked(userId, context?.journalUnlockToken);
    } catch {
      return {
        excluded: true,
        reason:
          'Journal entries require a valid, unexpired x-journal-unlock-token ' +
          '(POST /journal/unlock) to be included in the export.',
      };
    }

    const entries = await this.prisma.journalEntry.findMany({
      where: { userId, deletedAt: null },
      orderBy: { occurredAt: 'desc' },
    });
    return { entries };
  }
}
