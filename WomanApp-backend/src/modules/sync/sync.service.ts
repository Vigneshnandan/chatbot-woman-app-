import { BadRequestException, Injectable } from '@nestjs/common';
import { FlowIntensity, LogSource } from '@prisma/client';
import { DateTime } from 'luxon';
import { PrismaService } from '../../infra/prisma/prisma.service';
import { DashboardCacheService } from '../dashboard/dashboard-cache.service';
import { CyclesService } from '../cycles/cycles.service';
import { WaterService } from '../water/water.service';
import {
  SyncBatchItemErrorDto,
  SyncBatchItemResultDto,
  SyncBatchResponseDto,
} from './dto/sync-batch-response.dto';
import {
  SyncBatchOperationDto,
  SyncModuleKey,
  SyncOperationKey,
} from './dto/sync-batch.dto';
import { SyncChangesResponseDto } from './dto/sync-changes.dto';
import {
  decodeSyncCursor,
  encodeSyncCursor,
  SyncCursor,
} from './sync-cursor.util';

interface ChangeRow {
  id: string;
  module: string;
  clientGeneratedId: string;
  occurredAt: Date;
  updatedAt: Date;
  deletedAt: Date | null;
  payload: Record<string, unknown>;
}

@Injectable()
export class SyncService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cycles: CyclesService,
    private readonly water: WaterService,
    private readonly dashboardCache: DashboardCacheService,
  ) {}

  async batch(
    userId: string,
    operations: SyncBatchOperationDto[],
  ): Promise<SyncBatchResponseDto> {
    const results: SyncBatchItemResultDto[] = [];
    let mutated = false;

    for (const operation of operations) {
      try {
        const record = await this.applyOperation(userId, operation);
        if (record) {
          mutated = true;
        }
        results.push({
          module: operation.module,
          op: operation.op,
          clientGeneratedId: operation.clientGeneratedId,
          success: true,
          record: record as Record<string, unknown> | null,
          error: null,
        });
      } catch (err) {
        results.push({
          module: operation.module,
          op: operation.op,
          clientGeneratedId: operation.clientGeneratedId,
          success: false,
          record: null,
          error: this.toError(err),
        });
      }
    }

    if (mutated) {
      await this.dashboardCache.invalidateUser(userId);
    }

    return { results };
  }

  async changes(
    userId: string,
    since?: string,
  ): Promise<SyncChangesResponseDto> {
    const cursor = since ? decodeSyncCursor(since) : null;
    const changes = await this.loadChanges(userId, cursor);
    const nextCursor =
      changes.length > 0
        ? encodeSyncCursor({
            updatedAt: changes[changes.length - 1].updatedAt.toISOString(),
            id: changes[changes.length - 1].id,
          })
        : cursor
          ? (since ?? null)
          : null;

    return {
      nextCursor,
      changes: changes.map((change) => ({
        module: change.module,
        op: change.deletedAt ? 'delete' : 'upsert',
        clientGeneratedId: change.clientGeneratedId,
        occurredAt: change.occurredAt.toISOString(),
        updatedAt: change.updatedAt.toISOString(),
        deletedAt: change.deletedAt ? change.deletedAt.toISOString() : null,
        payload: change.payload,
      })),
    };
  }

  private async applyOperation(
    userId: string,
    operation: SyncBatchOperationDto,
  ): Promise<unknown | null> {
    if (operation.module === SyncModuleKey.period) {
      return this.syncPeriod(userId, operation);
    }
    if (operation.module === SyncModuleKey.water) {
      return this.syncWater(userId, operation);
    }
    return this.syncMood(userId, operation);
  }

  private async syncPeriod(
    userId: string,
    operation: SyncBatchOperationDto,
  ): Promise<unknown | null> {
    const payload = operation.payload ?? {};
    if (operation.op === SyncOperationKey.delete) {
      const result = await this.cycles.syncPeriodOperation(userId, {
        op: 'delete',
        clientGeneratedId: operation.clientGeneratedId,
        occurredAt: operation.occurredAt,
        payload: {},
      });
      return result;
    }

    const endDate =
      typeof payload.endDate === 'string' ? payload.endDate : null;
    const flowIntensity = payload.flowIntensity as FlowIntensity | undefined;

    const result = await this.cycles.syncPeriodOperation(userId, {
      op: operation.op,
      clientGeneratedId: operation.clientGeneratedId,
      occurredAt: operation.occurredAt,
      payload: { endDate, flowIntensity },
    });
    return result;
  }

  private async syncWater(
    userId: string,
    operation: SyncBatchOperationDto,
  ): Promise<unknown | null> {
    const payload = operation.payload ?? {};
    if (operation.op === SyncOperationKey.delete) {
      return this.water.syncWaterOperation(userId, {
        op: 'delete',
        clientGeneratedId: operation.clientGeneratedId,
        occurredAt: operation.occurredAt,
        payload: {},
      });
    }

    return this.water.syncWaterOperation(userId, {
      op: operation.op,
      clientGeneratedId: operation.clientGeneratedId,
      occurredAt: operation.occurredAt,
      payload: {
        amountMl:
          typeof payload.amountMl === 'number' ? payload.amountMl : undefined,
        presetAmountMl:
          typeof payload.presetAmountMl === 'number'
            ? payload.presetAmountMl
            : undefined,
      },
    });
  }

  private async syncMood(
    userId: string,
    operation: SyncBatchOperationDto,
  ): Promise<unknown | null> {
    const payload = operation.payload ?? {};
    if (operation.op === SyncOperationKey.delete) {
      const existing = await this.prisma.moodLog.findUnique({
        where: {
          userId_clientGeneratedId: {
            userId,
            clientGeneratedId: operation.clientGeneratedId,
          },
        },
      });
      if (!existing || existing.deletedAt) {
        return existing ? this.mapMood(existing) : null;
      }

      const row = await this.prisma.moodLog.update({
        where: { id: existing.id },
        data: { deletedAt: new Date(), source: 'sync' },
      });
      await this.dashboardCache.invalidateUser(userId);
      return this.mapMood(row);
    }

    const score = typeof payload.score === 'number' ? payload.score : NaN;
    if (!Number.isInteger(score) || score < 1 || score > 5) {
      throw new BadRequestException({
        code: 'INVALID_MOOD_SCORE',
        message: 'score must be an integer between 1 and 5.',
      });
    }

    const tags = Array.isArray(payload.tags)
      ? payload.tags.filter((tag): tag is string => typeof tag === 'string')
      : [];

    const occurredAt = DateTime.fromISO(operation.occurredAt, { zone: 'utc' });
    if (!occurredAt.isValid) {
      throw new BadRequestException({
        code: 'INVALID_DATE',
        message: 'occurred_at must be a valid ISO timestamp.',
      });
    }

    const row = await this.prisma.moodLog.upsert({
      where: {
        userId_clientGeneratedId: {
          userId,
          clientGeneratedId: operation.clientGeneratedId,
        },
      },
      create: {
        userId,
        clientGeneratedId: operation.clientGeneratedId,
        occurredAt: occurredAt.toJSDate(),
        score,
        tags,
        source: 'sync',
      },
      update: {
        occurredAt: occurredAt.toJSDate(),
        score,
        tags,
        deletedAt: null,
        source: 'sync',
      },
    });

    await this.dashboardCache.invalidateUser(userId);
    return this.mapMood(row);
  }

  private async loadChanges(
    userId: string,
    cursor: SyncCursor | null,
  ): Promise<ChangeRow[]> {
    const since = cursor ? new Date(cursor.updatedAt) : null;
    const cursorId = cursor?.id ?? null;
    const updatedAtFilter = since
      ? {
          OR: cursorId
            ? [
                { updatedAt: { gt: since } },
                { updatedAt: since, id: { gt: cursorId } },
              ]
            : [{ updatedAt: { gt: since } }],
        }
      : {};
    const [periodLogs, waterLogs, moodLogs] = await Promise.all([
      this.prisma.periodLog.findMany({
        where: { userId, ...updatedAtFilter },
        orderBy: [{ updatedAt: 'asc' }, { id: 'asc' }],
      }),
      this.prisma.waterLog.findMany({
        where: { userId, ...updatedAtFilter },
        orderBy: [{ updatedAt: 'asc' }, { id: 'asc' }],
      }),
      this.prisma.moodLog.findMany({
        where: { userId, ...updatedAtFilter },
        orderBy: [{ updatedAt: 'asc' }, { id: 'asc' }],
      }),
    ]);

    const changes: ChangeRow[] = [
      ...periodLogs.map((row) => ({
        id: row.id,
        module: 'period',
        clientGeneratedId: row.clientGeneratedId,
        occurredAt: row.occurredAt,
        updatedAt: row.updatedAt,
        deletedAt: row.deletedAt,
        payload: {
          id: row.id,
          startDate: row.occurredAt.toISOString(),
          endDate: row.endDate ? row.endDate.toISOString() : null,
          flowIntensity: row.flowIntensity,
          source: row.source,
        },
      })),
      ...waterLogs.map((row) => ({
        id: row.id,
        module: 'water',
        clientGeneratedId: row.clientGeneratedId,
        occurredAt: row.occurredAt,
        updatedAt: row.updatedAt,
        deletedAt: row.deletedAt,
        payload: {
          id: row.id,
          amountMl: row.amountMl,
          occurredAt: row.occurredAt.toISOString(),
          source: row.source,
        },
      })),
      ...moodLogs.map((row) => ({
        id: row.id,
        module: 'mood',
        clientGeneratedId: row.clientGeneratedId,
        occurredAt: row.occurredAt,
        updatedAt: row.updatedAt,
        deletedAt: row.deletedAt,
        payload: {
          id: row.id,
          score: row.score,
          tags: row.tags,
          occurredAt: row.occurredAt.toISOString(),
          source: row.source,
        },
      })),
    ].sort((left, right) => {
      const delta = left.updatedAt.getTime() - right.updatedAt.getTime();
      return delta !== 0 ? delta : left.id.localeCompare(right.id);
    });

    return changes;
  }

  private mapMood(row: {
    id: string;
    clientGeneratedId: string;
    occurredAt: Date;
    score: number;
    tags: string[];
    source: LogSource;
    createdAt: Date;
    updatedAt: Date;
    deletedAt?: Date | null;
  }): Record<string, unknown> {
    return {
      id: row.id,
      clientGeneratedId: row.clientGeneratedId,
      occurredAt: row.occurredAt.toISOString(),
      score: row.score,
      tags: row.tags,
      source: row.source,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
      deletedAt: row.deletedAt ? row.deletedAt.toISOString() : null,
    };
  }

  private toError(err: unknown): SyncBatchItemErrorDto {
    if (err instanceof BadRequestException) {
      const response = err.getResponse() as
        { code?: string; message?: string } | string;
      if (typeof response === 'string') {
        return { code: 'BAD_REQUEST', message: response };
      }
      return {
        code: response.code ?? 'BAD_REQUEST',
        message: response.message ?? 'The operation was rejected.',
      };
    }

    return {
      code: 'SYNC_OPERATION_FAILED',
      message: (err as Error).message,
    };
  }
}
