import { BadRequestException, Injectable } from '@nestjs/common';
import { ExerciseLog, StepLog } from '@prisma/client';
import { DateTime } from 'luxon';
import { DashboardCacheService } from '../dashboard/dashboard-cache.service';
import { PrismaService } from '../../infra/prisma/prisma.service';
import { estimateCaloriesBurned } from './fitness-calculations';
import { CreateExerciseLogDto, UpsertStepLogDto } from './dto/fitness.dto';

@Injectable()
export class FitnessService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly dashboardCache: DashboardCacheService,
  ) {}

  async logExercise(
    userId: string,
    dto: CreateExerciseLogDto,
  ): Promise<unknown> {
    const existing = await this.prisma.exerciseLog.findUnique({
      where: {
        userId_clientGeneratedId: {
          userId,
          clientGeneratedId: dto.clientGeneratedId,
        },
      },
    });
    if (existing) return this.mapExercise(existing);
    const profile = await this.prisma.userProfile.findUniqueOrThrow({
      where: { userId },
    });
    const weightKg = profile.weightKg ? Number(profile.weightKg) : 65;
    const caloriesBurned = estimateCaloriesBurned({ ...dto, weightKg });
    const row = await this.prisma.exerciseLog.create({
      data: {
        userId,
        clientGeneratedId: dto.clientGeneratedId,
        occurredAt: this.parseInstant(dto.occurredAt),
        type: dto.type,
        durationMinutes: dto.durationMinutes,
        intensity: dto.intensity,
        caloriesBurned,
      },
    });
    await this.dashboardCache.invalidateUser(userId);
    return this.mapExercise(row);
  }

  async upsertSteps(userId: string, dto: UpsertStepLogDto): Promise<unknown> {
    const profile = await this.prisma.userProfile.findUniqueOrThrow({
      where: { userId },
    });
    const occurredAt = DateTime.fromISO(dto.localDate, {
      zone: profile.timezone,
    }).startOf('day');
    if (!occurredAt.isValid) {
      throw new BadRequestException({
        code: 'INVALID_DATE',
        message: 'localDate must be YYYY-MM-DD.',
      });
    }
    const existingForDay = await this.prisma.stepLog.findFirst({
      where: {
        userId,
        deletedAt: null,
        occurredAt: {
          gte: occurredAt.toUTC().toJSDate(),
          lte: occurredAt.endOf('day').toUTC().toJSDate(),
        },
        source: 'manual',
      },
    });
    const row = existingForDay
      ? await this.prisma.stepLog.update({
          where: { id: existingForDay.id },
          data: { steps: dto.steps, clientGeneratedId: dto.clientGeneratedId },
        })
      : await this.prisma.stepLog.create({
          data: {
            userId,
            clientGeneratedId: dto.clientGeneratedId,
            occurredAt: occurredAt.toUTC().toJSDate(),
            steps: dto.steps,
            source: 'manual',
          },
        });
    await this.dashboardCache.invalidateUser(userId);
    return this.mapSteps(row);
  }

  async trends(userId: string): Promise<unknown> {
    const [exerciseRows, stepRows] = await Promise.all([
      this.prisma.exerciseLog.findMany({
        where: { userId, deletedAt: null },
        orderBy: { occurredAt: 'asc' },
      }),
      this.prisma.stepLog.findMany({
        where: { userId, deletedAt: null },
        orderBy: { occurredAt: 'asc' },
      }),
    ]);
    return {
      exerciseFrequency: exerciseRows.length,
      caloriesBurned: exerciseRows.reduce(
        (sum, row) => sum + (row.caloriesBurned ?? 0),
        0,
      ),
      averageSteps:
        stepRows.length > 0
          ? Math.round(
              stepRows.reduce((sum, row) => sum + row.steps, 0) /
                stepRows.length,
            )
          : 0,
      exercises: exerciseRows.map((row) => this.mapExercise(row)),
      steps: stepRows.map((row) => this.mapSteps(row)),
    };
  }

  async dashboard(userId: string): Promise<unknown> {
    return this.trends(userId);
  }

  private parseInstant(value: string): Date {
    const parsed = DateTime.fromISO(value, { zone: 'utc' });
    if (!parsed.isValid) {
      throw new BadRequestException({
        code: 'INVALID_DATE',
        message: 'occurredAt must be valid ISO.',
      });
    }
    return parsed.toJSDate();
  }

  private mapExercise(row: ExerciseLog): Record<string, unknown> {
    return {
      id: row.id,
      clientGeneratedId: row.clientGeneratedId,
      occurredAt: row.occurredAt.toISOString(),
      type: row.type,
      durationMinutes: row.durationMinutes,
      intensity: row.intensity,
      caloriesBurned: row.caloriesBurned,
    };
  }

  private mapSteps(row: StepLog): Record<string, unknown> {
    return {
      id: row.id,
      clientGeneratedId: row.clientGeneratedId,
      occurredAt: row.occurredAt.toISOString(),
      steps: row.steps,
      source: row.source,
    };
  }
}
