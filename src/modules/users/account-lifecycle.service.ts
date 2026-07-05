import { InjectQueue } from '@nestjs/bullmq';
import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Queue, QueueEvents } from 'bullmq';
import { AuditLogService } from '../../infra/audit/audit-log.service';
import { PrismaService } from '../../infra/prisma/prisma.service';
import { parseRedisConnection } from '../../infra/queue/redis-connection.util';
import type { RequestContext } from '../auth/auth.utils';
import type { AccountPurgeJobData } from './processors/account-purge.processor';
import type { DataExportJobData } from './processors/data-export.processor';

/** How long the client waits for the (small, synchronous-feeling) export job to complete. */
const EXPORT_TIMEOUT_MS = 15_000;

@Injectable()
export class AccountLifecycleService implements OnModuleDestroy {
  private readonly exportQueueEvents: QueueEvents;

  constructor(
    @InjectQueue('account-purge')
    private readonly purgeQueue: Queue<AccountPurgeJobData>,
    @InjectQueue('data-export')
    private readonly exportQueue: Queue<DataExportJobData>,
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly audit: AuditLogService,
  ) {
    // QueueEvents needs its own dedicated connection (see infra/queue/queue.module.ts).
    this.exportQueueEvents = new QueueEvents('data-export', {
      connection: parseRedisConnection(config.getOrThrow<string>('redis.url')),
    });
  }

  async onModuleDestroy(): Promise<void> {
    await this.exportQueueEvents.close();
  }

  /**
   * Self-service deletion: immediate soft-delete + session revocation, plus a
   * delayed hard-purge job at the configured SLA. Calling this twice for the
   * same user is a no-op on the second call (BullMQ dedupes by `jobId`).
   */
  async requestDeletion(
    userId: string,
    context: RequestContext,
  ): Promise<{ purgeScheduledFor: Date }> {
    const slaDays = this.config.getOrThrow<number>(
      'auth.accountDeletionSlaDays',
    );
    const purgeScheduledFor = new Date(Date.now() + slaDays * 86_400_000);

    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: userId },
        data: { status: 'pending_deletion', deletedAt: new Date() },
      }),
      this.prisma.refreshToken.updateMany({
        where: { userId, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
    ]);

    await this.purgeQueue.add(
      'purge',
      { userId },
      {
        delay: purgeScheduledFor.getTime() - Date.now(),
        jobId: `purge-${userId}`,
      },
    );

    await this.audit.record({
      userId,
      action: 'account_deletion_requested',
      ipAddress: context.ip,
      userAgent: context.userAgent,
      metadata: { purgeScheduledFor: purgeScheduledFor.toISOString() },
    });

    return { purgeScheduledFor };
  }

  /** Enqueues the export job and awaits its (typically near-instant) result. */
  async exportData(
    userId: string,
    context: RequestContext,
    journalUnlockToken?: string,
  ): Promise<Record<string, unknown>> {
    const job = await this.exportQueue.add(
      'export',
      { userId, journalUnlockToken },
      // The job payload can carry a journal unlock token — never let it (or
      // anything else in the export job) linger in Redis job history once
      // processed; the result is already returned synchronously below.
      { removeOnComplete: true, removeOnFail: true },
    );
    const result = await job.waitUntilFinished(
      this.exportQueueEvents,
      EXPORT_TIMEOUT_MS,
    );

    await this.audit.record({
      userId,
      action: 'data_export_requested',
      ipAddress: context.ip,
      userAgent: context.userAgent,
    });

    return result as Record<string, unknown>;
  }
}
