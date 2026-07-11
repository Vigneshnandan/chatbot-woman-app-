import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../infra/prisma/prisma.service';

export interface RelevantContextRow {
  content: string;
  similarity: number;
}

@Injectable()
export class VectorRepository {
  constructor(private readonly prisma: PrismaService) {}

  async upsertEmbedding(
    userId: string,
    content: string,
    embedding: number[],
  ): Promise<void> {
    await this.prisma.$executeRaw`
      INSERT INTO "chat_context_embeddings" (user_id, content, embedding)
      VALUES (${userId}::uuid, ${content}, ${JSON.stringify(embedding)}::vector)
      ON CONFLICT DO NOTHING
    `;
  }

  async searchSimilar(
    userId: string,
    embedding: number[],
    limit = 5,
    threshold = 0.7,
  ): Promise<RelevantContextRow[]> {
    const rows = await this.prisma.$queryRaw<RelevantContextRow[]>`
      SELECT
        content,
        1 - (embedding <=> ${JSON.stringify(embedding)}::vector) AS similarity
      FROM "chat_context_embeddings"
      WHERE user_id = ${userId}::uuid
        AND 1 - (embedding <=> ${JSON.stringify(embedding)}::vector) >= ${threshold}
      ORDER BY similarity DESC
      LIMIT ${limit}
    `;
    return rows;
  }
}
