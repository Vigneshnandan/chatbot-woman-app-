import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../infra/prisma/prisma.service';
import type { DataExporter } from './data-exporter.interface';

@Injectable()
export class MoodSleepDataExporter implements DataExporter {
  readonly key = 'moodAndSleep';

  constructor(private readonly prisma: PrismaService) {}

  async exportForUser(userId: string): Promise<unknown> {
    const [moodLogs, sleepLogs] = await Promise.all([
      this.prisma.moodLog.findMany({
        where: { userId, deletedAt: null },
        orderBy: { occurredAt: 'desc' },
      }),
      this.prisma.sleepLog.findMany({
        where: { userId, deletedAt: null },
        orderBy: { occurredAt: 'desc' },
      }),
    ]);
    return { moodLogs, sleepLogs };
  }
}
