import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../infra/prisma/prisma.service';
import type { DataExporter } from './data-exporter.interface';

@Injectable()
export class FitnessDataExporter implements DataExporter {
  readonly key = 'fitness';

  constructor(private readonly prisma: PrismaService) {}

  async exportForUser(userId: string): Promise<unknown> {
    const [exercises, steps] = await Promise.all([
      this.prisma.exerciseLog.findMany({
        where: { userId, deletedAt: null },
        orderBy: { occurredAt: 'desc' },
      }),
      this.prisma.stepLog.findMany({
        where: { userId, deletedAt: null },
        orderBy: { occurredAt: 'desc' },
      }),
    ]);
    return { exercises, steps };
  }
}
