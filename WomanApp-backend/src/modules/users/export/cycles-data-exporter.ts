import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../infra/prisma/prisma.service';
import type { DataExporter } from './data-exporter.interface';

@Injectable()
export class CyclesDataExporter implements DataExporter {
  readonly key = 'cycles';

  constructor(private readonly prisma: PrismaService) {}

  async exportForUser(userId: string): Promise<unknown> {
    const [periods, symptoms] = await Promise.all([
      this.prisma.periodLog.findMany({
        where: { userId, deletedAt: null },
        orderBy: { occurredAt: 'desc' },
      }),
      this.prisma.symptomLog.findMany({
        where: { userId, deletedAt: null },
        orderBy: { occurredAt: 'desc' },
      }),
    ]);
    return { periods, symptoms };
  }
}
