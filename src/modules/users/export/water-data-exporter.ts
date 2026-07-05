import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../infra/prisma/prisma.service';
import type { DataExporter } from './data-exporter.interface';

@Injectable()
export class WaterDataExporter implements DataExporter {
  readonly key = 'water';

  constructor(private readonly prisma: PrismaService) {}

  async exportForUser(userId: string): Promise<unknown> {
    // waterGoalMl lives on user_profiles and is already covered by AccountDataExporter.
    const logs = await this.prisma.waterLog.findMany({
      where: { userId, deletedAt: null },
      orderBy: { occurredAt: 'desc' },
    });
    return { logs };
  }
}
