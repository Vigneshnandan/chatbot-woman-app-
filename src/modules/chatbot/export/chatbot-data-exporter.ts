import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../infra/prisma/prisma.service';
import type { DataExporter } from '../../users/export/data-exporter.interface';

@Injectable()
export class ChatbotDataExporter implements DataExporter {
  readonly key = 'chatbot';

  constructor(private readonly prisma: PrismaService) {}

  async exportForUser(userId: string): Promise<unknown> {
    const conversations = await this.prisma.chatConversation.findMany({
      where: { userId, deletedAt: null },
      include: { messages: { orderBy: { createdAt: 'asc' } } },
      orderBy: { updatedAt: 'desc' },
    });
    return { conversations };
  }
}
