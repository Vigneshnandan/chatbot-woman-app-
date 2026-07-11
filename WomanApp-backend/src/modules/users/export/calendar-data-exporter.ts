import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../infra/prisma/prisma.service';
import type { DataExporter } from './data-exporter.interface';

@Injectable()
export class CalendarDataExporter implements DataExporter {
  readonly key = 'calendar';

  constructor(private readonly prisma: PrismaService) {}

  async exportForUser(userId: string): Promise<unknown> {
    // Predicted period/ovulation entries are computed live, never persisted
    // (see docs/data-model.md) — nothing to export beyond real event/note rows.
    const [events, dailyNotes] = await Promise.all([
      this.prisma.calendarEvent.findMany({
        where: { userId, deletedAt: null },
        orderBy: { startAt: 'desc' },
      }),
      this.prisma.calendarDailyNote.findMany({
        where: { userId },
        orderBy: { localDate: 'desc' },
      }),
    ]);
    return { events, dailyNotes };
  }
}
