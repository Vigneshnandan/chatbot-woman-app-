import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../infra/prisma/prisma.service';
import type { DataExporter } from './data-exporter.interface';

@Injectable()
export class InsightsDataExporter implements DataExporter {
  readonly key = 'insights';

  constructor(private readonly prisma: PrismaService) {}

  async exportForUser(userId: string): Promise<unknown> {
    const insights = await this.prisma.insight.findMany({
      where: { userId },
      orderBy: { computedAt: 'desc' },
    });
    return { insights };
  }
}
