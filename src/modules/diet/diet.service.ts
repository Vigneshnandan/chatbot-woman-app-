import { BadRequestException, Injectable } from '@nestjs/common';
import { MealLog, WeightLog } from '@prisma/client';
import { DateTime } from 'luxon';
import { DashboardCacheService } from '../dashboard/dashboard-cache.service';
import { PrismaService } from '../../infra/prisma/prisma.service';
import { BMI_DISCLAIMER, calculateBmi, classifyBmi } from './diet-calculations';
import {
  CreateMealLogDto,
  CreateWeightLogDto,
  UpdateCalorieGoalDto,
} from './dto/diet.dto';

@Injectable()
export class DietService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly dashboardCache: DashboardCacheService,
  ) {}

  async updateGoal(
    userId: string,
    dto: UpdateCalorieGoalDto,
  ): Promise<unknown> {
    const profile = await this.prisma.userProfile.update({
      where: { userId },
      data: { dailyCalorieGoal: dto.dailyCalorieGoal },
    });
    await this.dashboardCache.invalidateUser(userId);
    return { dailyCalorieGoal: profile.dailyCalorieGoal };
  }

  async logMeal(userId: string, dto: CreateMealLogDto): Promise<unknown> {
    const existing = await this.prisma.mealLog.findUnique({
      where: {
        userId_clientGeneratedId: {
          userId,
          clientGeneratedId: dto.clientGeneratedId,
        },
      },
    });
    if (existing) return this.mapMeal(existing);
    const row = await this.prisma.mealLog.create({
      data: {
        userId,
        clientGeneratedId: dto.clientGeneratedId,
        occurredAt: this.parseInstant(dto.occurredAt, 'occurredAt'),
        mealName: dto.mealName,
        calories: dto.calories,
        mealType: dto.mealType,
        proteinG: dto.proteinG,
        carbsG: dto.carbsG,
        fatG: dto.fatG,
      },
    });
    await this.dashboardCache.invalidateUser(userId);
    return this.mapMeal(row);
  }

  async logWeight(userId: string, dto: CreateWeightLogDto): Promise<unknown> {
    const existing = await this.prisma.weightLog.findUnique({
      where: {
        userId_clientGeneratedId: {
          userId,
          clientGeneratedId: dto.clientGeneratedId,
        },
      },
    });
    if (existing) return this.mapWeight(existing);
    const row = await this.prisma.weightLog.create({
      data: {
        userId,
        clientGeneratedId: dto.clientGeneratedId,
        occurredAt: this.parseInstant(dto.occurredAt, 'occurredAt'),
        weightKg: dto.weightKg,
      },
    });
    await this.prisma.userProfile.update({
      where: { userId },
      data: { weightKg: dto.weightKg },
    });
    await this.dashboardCache.invalidateUser(userId);
    return this.mapWeight(row);
  }

  async weightHistory(userId: string): Promise<unknown> {
    const rows = await this.prisma.weightLog.findMany({
      where: { userId, deletedAt: null },
      orderBy: { occurredAt: 'asc' },
    });
    return { series: rows.map((row) => this.mapWeight(row)) };
  }

  async getBmi(userId: string): Promise<unknown> {
    const profile = await this.prisma.userProfile.findUniqueOrThrow({
      where: { userId },
    });
    const latest = await this.prisma.weightLog.findFirst({
      where: { userId, deletedAt: null },
      orderBy: { occurredAt: 'desc' },
    });
    const heightCm = profile.heightCm ? Number(profile.heightCm) : null;
    const weightKg = latest
      ? Number(latest.weightKg)
      : profile.weightKg
        ? Number(profile.weightKg)
        : null;
    if (!heightCm || !weightKg) {
      throw new BadRequestException({
        code: 'BMI_INPUTS_MISSING',
        message: 'Height and weight are required to compute BMI.',
      });
    }
    const bmi = calculateBmi(heightCm, weightKg);
    return { bmi, category: classifyBmi(bmi), disclaimer: BMI_DISCLAIMER };
  }

  async today(userId: string): Promise<unknown> {
    const profile = await this.prisma.userProfile.findUniqueOrThrow({
      where: { userId },
    });
    const start = DateTime.now().setZone(profile.timezone).startOf('day');
    const end = start.endOf('day');
    const rows = await this.prisma.mealLog.findMany({
      where: {
        userId,
        deletedAt: null,
        occurredAt: {
          gte: start.toUTC().toJSDate(),
          lte: end.toUTC().toJSDate(),
        },
      },
      orderBy: { occurredAt: 'asc' },
    });
    const caloriesConsumed = rows.reduce((sum, row) => sum + row.calories, 0);
    const goal = profile.dailyCalorieGoal ?? 2000;
    return {
      caloriesConsumed,
      dailyCalorieGoal: goal,
      remainingCalories: Math.max(0, goal - caloriesConsumed),
      meals: rows.map((row) => this.mapMeal(row)),
    };
  }

  private parseInstant(value: string, field: string): Date {
    const parsed = DateTime.fromISO(value, { zone: 'utc' });
    if (!parsed.isValid) {
      throw new BadRequestException({
        code: 'INVALID_DATE',
        message: `${field} must be a valid ISO timestamp.`,
      });
    }
    return parsed.toJSDate();
  }

  private mapMeal(row: MealLog): Record<string, unknown> {
    return {
      id: row.id,
      clientGeneratedId: row.clientGeneratedId,
      occurredAt: row.occurredAt.toISOString(),
      mealName: row.mealName,
      calories: row.calories,
      mealType: row.mealType,
      proteinG: row.proteinG ? Number(row.proteinG) : null,
      carbsG: row.carbsG ? Number(row.carbsG) : null,
      fatG: row.fatG ? Number(row.fatG) : null,
    };
  }

  private mapWeight(row: WeightLog): Record<string, unknown> {
    return {
      id: row.id,
      clientGeneratedId: row.clientGeneratedId,
      occurredAt: row.occurredAt.toISOString(),
      weightKg: Number(row.weightKg),
    };
  }
}
