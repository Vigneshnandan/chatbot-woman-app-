import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DateTime } from 'luxon';
import { DashboardCacheService } from '../dashboard/dashboard-cache.service';
import { NotificationsService } from '../notifications/scheduling/notifications.service';
import { PrismaService } from '../../infra/prisma/prisma.service';
import {
  CreateProductPurchaseDto,
  CreateRoutineCompletionDto,
  CreateRoutineDto,
  CreateRoutineStepDto,
} from './dto/beauty.dto';

@Injectable()
export class BeautyService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
    private readonly dashboardCache: DashboardCacheService,
  ) {}

  async createRoutine(userId: string, dto: CreateRoutineDto): Promise<unknown> {
    const existing = await this.prisma.beautyRoutine.findUnique({
      where: {
        userId_clientGeneratedId: {
          userId,
          clientGeneratedId: dto.clientGeneratedId,
        },
      },
      include: { steps: true },
    });
    if (existing) return existing;
    const row = await this.prisma.beautyRoutine.create({
      data: {
        userId,
        clientGeneratedId: dto.clientGeneratedId,
        name: dto.name,
        category: dto.category,
      },
      include: { steps: true },
    });
    if (dto.reminderLocalTime) {
      const profile = await this.prisma.userProfile.findUniqueOrThrow({
        where: { userId },
      });
      await this.notifications.schedule({
        userId,
        category: 'routine_reminder',
        referenceId: row.id,
        recurringLocalTime: {
          time: dto.reminderLocalTime,
          timezone: profile.timezone,
        },
        payload: {
          title: row.name,
          body: 'Routine reminder',
          routineId: row.id,
        },
      });
    }
    await this.dashboardCache.invalidateUser(userId);
    return row;
  }

  async addStep(
    userId: string,
    routineId: string,
    dto: CreateRoutineStepDto,
  ): Promise<unknown> {
    await this.assertRoutine(userId, routineId);
    const row = await this.prisma.routineStep.upsert({
      where: {
        userId_clientGeneratedId: {
          userId,
          clientGeneratedId: dto.clientGeneratedId,
        },
      },
      create: {
        userId,
        routineId,
        clientGeneratedId: dto.clientGeneratedId,
        stepOrder: dto.stepOrder,
        title: dto.title,
        instructions: dto.instructions,
      },
      update: {
        stepOrder: dto.stepOrder,
        title: dto.title,
        instructions: dto.instructions,
      },
    });
    await this.dashboardCache.invalidateUser(userId);
    return row;
  }

  async completeRoutine(
    userId: string,
    routineId: string,
    dto: CreateRoutineCompletionDto,
  ): Promise<unknown> {
    await this.assertRoutine(userId, routineId);
    const existing = await this.prisma.routineCompletion.findUnique({
      where: {
        userId_clientGeneratedId: {
          userId,
          clientGeneratedId: dto.clientGeneratedId,
        },
      },
    });
    if (existing) return existing;
    const row = await this.prisma.routineCompletion.create({
      data: {
        userId,
        routineId,
        clientGeneratedId: dto.clientGeneratedId,
        occurredAt: this.parseInstant(dto.occurredAt),
      },
    });
    await this.updateRoutineStreak(userId, routineId);
    await this.dashboardCache.invalidateUser(userId);
    return row;
  }

  async listRoutines(userId: string): Promise<unknown> {
    return this.prisma.beautyRoutine.findMany({
      where: { userId, deletedAt: null },
      include: { steps: { orderBy: { stepOrder: 'asc' } }, completions: true },
      orderBy: { createdAt: 'desc' },
    });
  }

  async logProductPurchase(
    userId: string,
    dto: CreateProductPurchaseDto,
  ): Promise<unknown> {
    const existing = await this.prisma.productPurchase.findUnique({
      where: {
        userId_clientGeneratedId: {
          userId,
          clientGeneratedId: dto.clientGeneratedId,
        },
      },
    });
    if (existing) return existing;
    const occurredAt = this.parseInstant(dto.occurredAt);
    const row = await this.prisma.productPurchase.create({
      data: {
        userId,
        clientGeneratedId: dto.clientGeneratedId,
        productName: dto.productName,
        occurredAt,
        estimatedDurationDays: dto.estimatedDurationDays,
      },
    });
    await this.notifications.schedule({
      userId,
      category: 'repurchase_reminder',
      referenceId: row.id,
      fireAt: DateTime.fromJSDate(occurredAt)
        .plus({ days: dto.estimatedDurationDays })
        .toJSDate(),
      payload: {
        title: dto.productName,
        body: 'Product may be running low',
        productPurchaseId: row.id,
      },
    });
    await this.dashboardCache.invalidateUser(userId);
    return row;
  }

  async dashboard(userId: string): Promise<unknown> {
    const [routines, streaks] = await Promise.all([
      this.prisma.beautyRoutine.count({
        where: { userId, deletedAt: null, isActive: true },
      }),
      this.prisma.userStreak.findMany({
        where: { userId, module: { startsWith: 'beauty_routine:' } },
      }),
    ]);
    return { activeRoutines: routines, streaks };
  }

  private async assertRoutine(
    userId: string,
    routineId: string,
  ): Promise<void> {
    const row = await this.prisma.beautyRoutine.findFirst({
      where: { id: routineId, userId, deletedAt: null },
    });
    if (!row)
      throw new NotFoundException({
        code: 'ROUTINE_NOT_FOUND',
        message: 'Routine not found.',
      });
  }

  private async updateRoutineStreak(
    userId: string,
    routineId: string,
  ): Promise<void> {
    const profile = await this.prisma.userProfile.findUniqueOrThrow({
      where: { userId },
    });
    const rows = await this.prisma.routineCompletion.findMany({
      where: { userId, routineId, deletedAt: null },
      orderBy: { occurredAt: 'asc' },
    });
    const days = [
      ...new Set(
        rows.map((row) =>
          DateTime.fromJSDate(row.occurredAt, { zone: 'utc' })
            .setZone(profile.timezone)
            .toISODate()!,
        ),
      ),
    ];
    let streak = 0;
    let longest = 0;
    let previous: DateTime | null = null;
    for (const day of days) {
      const current = DateTime.fromISO(day, { zone: profile.timezone });
      streak =
        previous && current.diff(previous, 'days').days === 1 ? streak + 1 : 1;
      longest = Math.max(longest, streak);
      previous = current;
    }
    await this.prisma.userStreak.upsert({
      where: {
        userId_module: { userId, module: `beauty_routine:${routineId}` },
      },
      create: {
        userId,
        module: `beauty_routine:${routineId}`,
        currentStreak: streak,
        longestStreak: longest,
        gamificationStage: streak >= 7 ? 'bloom' : streak >= 3 ? 'bud' : 'seed',
      },
      update: {
        currentStreak: streak,
        longestStreak: longest,
        gamificationStage: streak >= 7 ? 'bloom' : streak >= 3 ? 'bud' : 'seed',
      },
    });
  }

  private parseInstant(value: string): Date {
    const parsed = DateTime.fromISO(value, { zone: 'utc' });
    if (!parsed.isValid)
      throw new BadRequestException({
        code: 'INVALID_DATE',
        message: 'Date must be valid ISO.',
      });
    return parsed.toJSDate();
  }
}
