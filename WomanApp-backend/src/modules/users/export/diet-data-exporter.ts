import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../infra/prisma/prisma.service';
import type { DataExporter } from './data-exporter.interface';

@Injectable()
export class DietDataExporter implements DataExporter {
  readonly key = 'diet';

  constructor(private readonly prisma: PrismaService) {}

  async exportForUser(userId: string): Promise<unknown> {
    // dailyCalorieGoal lives on user_profiles and is already covered by AccountDataExporter.
    const [meals, weights] = await Promise.all([
      this.prisma.mealLog.findMany({
        where: { userId, deletedAt: null },
        orderBy: { occurredAt: 'desc' },
      }),
      this.prisma.weightLog.findMany({
        where: { userId, deletedAt: null },
        orderBy: { occurredAt: 'desc' },
      }),
    ]);
    return { meals, weights };
  }
}
