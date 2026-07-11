import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { JournalEntry, JournalEntryType, Prisma } from '@prisma/client';
import { DateTime } from 'luxon';
import { DashboardCacheService } from '../dashboard/dashboard-cache.service';
import { PrismaService } from '../../infra/prisma/prisma.service';
import {
  CreateJournalEntryDto,
  JournalEntryResponseDto,
  UpdateJournalEntryDto,
} from './dto/journal-entry.dto';
import {
  JournalListQueryDto,
  JournalSearchQueryDto,
} from './dto/journal-query.dto';
import {
  JOURNAL_STORAGE,
  JournalStorage,
} from './storage/journal-storage.interface';

@Injectable()
export class JournalService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly dashboardCache: DashboardCacheService,
    @Inject(JOURNAL_STORAGE) private readonly storage: JournalStorage,
  ) {}

  async createEntry(
    userId: string,
    dto: CreateJournalEntryDto,
  ): Promise<JournalEntryResponseDto> {
    const existing = await this.prisma.journalEntry.findUnique({
      where: {
        userId_clientGeneratedId: {
          userId,
          clientGeneratedId: dto.clientGeneratedId,
        },
      },
    });
    if (existing) {
      return this.mapEntry(existing);
    }

    this.assertEntryShape(dto.entryType, dto.content, dto.gratitudeItems);
    const occurredAt = this.parseInstant(dto.occurredAt);
    const row = await this.prisma.journalEntry.create({
      data: {
        userId,
        clientGeneratedId: dto.clientGeneratedId,
        entryType: dto.entryType,
        occurredAt,
        content: dto.content,
        gratitudeItems: dto.gratitudeItems ?? Prisma.JsonNull,
        moodTag: dto.moodTag,
        photoKey: this.storage.normalizePhotoKey(dto.photoKey),
      },
    });
    await this.dashboardCache.invalidateUser(userId);
    return this.mapEntry(row);
  }

  async listEntries(
    userId: string,
    query: JournalListQueryDto,
  ): Promise<JournalEntryResponseDto[]> {
    const from = query.from ? this.parseInstant(query.from) : undefined;
    const to = query.to ? this.parseInstant(query.to) : undefined;
    const rows = await this.prisma.journalEntry.findMany({
      where: {
        userId,
        deletedAt: null,
        occurredAt: { gte: from, lte: to },
      },
      orderBy: { occurredAt: 'desc' },
      take: 100,
    });
    return rows.map((row) => this.mapEntry(row));
  }

  async getEntry(userId: string, id: string): Promise<JournalEntryResponseDto> {
    const row = await this.findOwnedEntry(userId, id);
    return this.mapEntry(row);
  }

  async updateEntry(
    userId: string,
    id: string,
    dto: UpdateJournalEntryDto,
  ): Promise<JournalEntryResponseDto> {
    const existing = await this.findOwnedEntry(userId, id);
    const content =
      dto.content === undefined ? existing.content : (dto.content ?? null);
    const gratitudeItems =
      dto.gratitudeItems === undefined
        ? (existing.gratitudeItems as string[] | null)
        : dto.gratitudeItems;
    this.assertEntryShape(
      existing.entryType,
      content,
      gratitudeItems ?? undefined,
    );

    const row = await this.prisma.journalEntry.update({
      where: { id },
      data: {
        content,
        gratitudeItems: gratitudeItems ?? Prisma.JsonNull,
        moodTag: dto.moodTag === undefined ? existing.moodTag : dto.moodTag,
        photoKey:
          dto.photoKey === undefined
            ? existing.photoKey
            : this.storage.normalizePhotoKey(dto.photoKey),
      },
    });
    await this.dashboardCache.invalidateUser(userId);
    return this.mapEntry(row);
  }

  async deleteEntry(userId: string, id: string): Promise<void> {
    const existing = await this.prisma.journalEntry.findFirst({
      where: { id, userId, deletedAt: null },
    });
    if (!existing) {
      return;
    }
    await this.prisma.journalEntry.update({
      where: { id },
      data: { deletedAt: new Date() },
    });
    await this.dashboardCache.invalidateUser(userId);
  }

  async search(
    userId: string,
    query: JournalSearchQueryDto,
  ): Promise<JournalEntryResponseDto[]> {
    const rows = await this.prisma.$queryRaw<JournalEntry[]>`
      SELECT
        id,
        client_generated_id AS "clientGeneratedId",
        user_id AS "userId",
        occurred_at AS "occurredAt",
        entry_type AS "entryType",
        content,
        gratitude_items AS "gratitudeItems",
        mood_tag AS "moodTag",
        photo_key AS "photoKey",
        source,
        created_at AS "createdAt",
        updated_at AS "updatedAt",
        deleted_at AS "deletedAt"
      FROM journal_entries
      WHERE user_id = ${userId}::uuid
        AND deleted_at IS NULL
        AND (
          to_tsvector('simple', coalesce(content, '') || ' ' || coalesce(mood_tag, ''))
          @@ plainto_tsquery('simple', ${query.q})
        )
      ORDER BY occurred_at DESC
      LIMIT 50
    `;
    return rows.map((row) => this.mapEntry(row));
  }

  private async findOwnedEntry(
    userId: string,
    id: string,
  ): Promise<JournalEntry> {
    const row = await this.prisma.journalEntry.findFirst({
      where: { id, userId, deletedAt: null },
    });
    if (!row) {
      throw new NotFoundException({
        code: 'JOURNAL_ENTRY_NOT_FOUND',
        message: 'Journal entry not found.',
      });
    }
    return row;
  }

  private assertEntryShape(
    entryType: JournalEntryType,
    content?: string | null,
    gratitudeItems?: string[] | null,
  ): void {
    if (entryType === 'gratitude') {
      if (!gratitudeItems || gratitudeItems.length !== 3) {
        throw new BadRequestException({
          code: 'INVALID_GRATITUDE_ENTRY',
          message: 'Gratitude entries require exactly three gratitude items.',
        });
      }
      return;
    }

    if (!content || content.trim().length === 0) {
      throw new BadRequestException({
        code: 'INVALID_JOURNAL_ENTRY',
        message: 'Freeform entries require content.',
      });
    }
  }

  private parseInstant(value: string): Date {
    const parsed = DateTime.fromISO(value, { zone: 'utc' });
    if (!parsed.isValid) {
      throw new BadRequestException({
        code: 'INVALID_DATE',
        message: 'occurredAt must be a valid ISO timestamp.',
      });
    }
    return parsed.toJSDate();
  }

  private mapEntry(row: JournalEntry): JournalEntryResponseDto {
    const gratitudeItems = Array.isArray(row.gratitudeItems)
      ? row.gratitudeItems.filter(
          (item): item is string => typeof item === 'string',
        )
      : null;
    return {
      id: row.id,
      clientGeneratedId: row.clientGeneratedId,
      entryType: row.entryType,
      occurredAt: row.occurredAt.toISOString(),
      content: row.content,
      gratitudeItems,
      moodTag: row.moodTag,
      photoKey: row.photoKey,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }
}
