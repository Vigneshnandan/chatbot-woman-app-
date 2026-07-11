import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../infra/prisma/prisma.service';
import type { DataExporter } from './data-exporter.interface';

@Injectable()
export class NotificationsDataExporter implements DataExporter {
  readonly key = 'notifications';

  constructor(private readonly prisma: PrismaService) {}

  async exportForUser(userId: string): Promise<unknown> {
    const [
      preferences,
      scheduledNotifications,
      deliveryLogs,
      deviceTokens,
      pushSubscriptions,
    ] = await Promise.all([
      this.prisma.notificationPreference.findMany({ where: { userId } }),
      this.prisma.scheduledNotification.findMany({ where: { userId } }),
      this.prisma.notificationDeliveryLog.findMany({
        where: { userId },
        orderBy: { createdAt: 'desc' },
      }),
      // Own device identifiers — a legitimate data-portability inclusion,
      // unlike auth secrets (password/refresh-token hashes are excluded
      // from AccountDataExporter): these aren't credentials, just registrations.
      this.prisma.deviceToken.findMany({ where: { userId } }),
      this.prisma.pushSubscription.findMany({ where: { userId } }),
    ]);
    return {
      preferences,
      scheduledNotifications,
      deliveryLogs,
      deviceTokens,
      pushSubscriptions,
    };
  }
}
