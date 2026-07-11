import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../infra/prisma/prisma.service';
import { RegisterDeviceDto } from './dto/register-device.dto';
import { RegisterSubscriptionDto } from './dto/register-subscription.dto';

@Injectable()
export class DevicesService {
  constructor(private readonly prisma: PrismaService) {}

  /** Idempotent: re-registering the same token (e.g. on every app open) just bumps lastSeenAt. */
  async registerDevice(userId: string, dto: RegisterDeviceDto): Promise<void> {
    await this.prisma.deviceToken.upsert({
      where: { fcmToken: dto.fcmToken },
      create: { userId, fcmToken: dto.fcmToken },
      update: { userId, lastSeenAt: new Date() },
    });
  }

  async registerSubscription(
    userId: string,
    dto: RegisterSubscriptionDto,
  ): Promise<void> {
    await this.prisma.pushSubscription.upsert({
      where: { endpoint: dto.endpoint },
      create: {
        userId,
        endpoint: dto.endpoint,
        p256dh: dto.keys.p256dh,
        auth: dto.keys.auth,
      },
      update: {
        userId,
        p256dh: dto.keys.p256dh,
        auth: dto.keys.auth,
        lastSeenAt: new Date(),
      },
    });
  }
}
