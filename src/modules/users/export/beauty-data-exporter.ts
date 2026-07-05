import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../infra/prisma/prisma.service';
import type { DataExporter } from './data-exporter.interface';

@Injectable()
export class BeautyDataExporter implements DataExporter {
  readonly key = 'beauty';

  constructor(private readonly prisma: PrismaService) {}

  async exportForUser(userId: string): Promise<unknown> {
    const [routines, steps, completions, purchases] = await Promise.all([
      this.prisma.beautyRoutine.findMany({
        where: { userId, deletedAt: null },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.routineStep.findMany({
        where: { userId, deletedAt: null },
        orderBy: [{ routineId: 'asc' }, { stepOrder: 'asc' }],
      }),
      this.prisma.routineCompletion.findMany({
        where: { userId, deletedAt: null },
        orderBy: { occurredAt: 'desc' },
      }),
      this.prisma.productPurchase.findMany({
        where: { userId, deletedAt: null },
        orderBy: { occurredAt: 'desc' },
      }),
    ]);
    return { routines, steps, completions, purchases };
  }
}
