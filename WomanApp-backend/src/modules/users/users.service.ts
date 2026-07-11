import { Injectable } from '@nestjs/common';
import type { UserProfile } from '@prisma/client';
import { PrismaService } from '../../infra/prisma/prisma.service';
import { NotificationsService } from '../notifications/scheduling/notifications.service';
import { MeResponseDto } from './dto/me-response.dto';
import { ProfileResponseDto } from './dto/profile-response.dto';
import { UpdateProfileDto } from './dto/update-profile.dto';

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
  ) {}

  async getMe(userId: string): Promise<MeResponseDto> {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      include: { profile: true },
    });
    return {
      id: user.id,
      email: user.email,
      status: user.status,
      createdAt: user.createdAt.toISOString(),
      profile: this.toProfileResponse(user.profile!),
    };
  }

  async getProfile(userId: string): Promise<ProfileResponseDto> {
    const profile = await this.prisma.userProfile.findUniqueOrThrow({
      where: { userId },
    });
    return this.toProfileResponse(profile);
  }

  async updateProfile(
    userId: string,
    dto: UpdateProfileDto,
  ): Promise<ProfileResponseDto> {
    const profile = await this.prisma.userProfile.update({
      where: { userId },
      data: dto,
    });

    // Fire-and-forget: NotificationsService never throws (see its own
    // contract), so this can't turn a successful profile update into a
    // failed request even if the notifications engine is down.
    if (dto.timezone !== undefined) {
      void this.notifications.rescheduleForUser(userId);
    }

    return this.toProfileResponse(profile);
  }

  private toProfileResponse(profile: UserProfile): ProfileResponseDto {
    return {
      displayName: profile.displayName,
      dateOfBirth: profile.dateOfBirth
        ? profile.dateOfBirth.toISOString().slice(0, 10)
        : null,
      avgCycleLength: profile.avgCycleLength,
      avgPeriodLength: profile.avgPeriodLength,
      heightCm: profile.heightCm ? profile.heightCm.toNumber() : null,
      weightKg: profile.weightKg ? profile.weightKg.toNumber() : null,
      timezone: profile.timezone,
      unitSystem: profile.unitSystem,
      locale: profile.locale,
    };
  }
}
