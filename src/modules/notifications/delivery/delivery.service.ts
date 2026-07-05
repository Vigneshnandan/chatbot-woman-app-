import { Injectable, Logger } from '@nestjs/common';
import type { NotificationChannel } from '@prisma/client';
import { PrismaService } from '../../../infra/prisma/prisma.service';
import { ConsolePushAdapter } from './console-push.adapter';
import { FcmPushAdapter } from './fcm-push.adapter';
import type {
  PushMessage,
  PushSendResult,
} from './push-channel-adapter.interface';
import { WebPushAdapter } from './web-push.adapter';

export interface DeliverToUserParams {
  userId: string;
  category: string;
  scheduledNotificationId?: string;
  message: PushMessage;
}

/**
 * Fans a notification out to every device/subscription a user has
 * registered, via the matching channel adapter, and logs one
 * `notification_delivery_log` row per attempt (so a client can later report
 * "opened" against the specific delivery it received — see
 * `message.data.deliveryLogId`).
 *
 * A user with zero registered devices/subscriptions still gets exactly one
 * `console` log entry — the notification still "fires" and is observable,
 * it just has nowhere real to be delivered.
 */
@Injectable()
export class DeliveryService {
  private readonly logger = new Logger(DeliveryService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly fcm: FcmPushAdapter,
    private readonly webPush: WebPushAdapter,
    private readonly console: ConsolePushAdapter,
  ) {}

  async deliverToUser(params: DeliverToUserParams): Promise<void> {
    const [deviceTokens, subscriptions] = await Promise.all([
      this.prisma.deviceToken.findMany({ where: { userId: params.userId } }),
      this.prisma.pushSubscription.findMany({
        where: { userId: params.userId },
      }),
    ]);

    if (deviceTokens.length === 0 && subscriptions.length === 0) {
      await this.sendAndLog(params, this.console, null);
      return;
    }

    await Promise.all([
      ...deviceTokens.map((device) =>
        this.sendAndLog(params, this.fcm, device.fcmToken),
      ),
      ...subscriptions.map((sub) =>
        this.sendAndLog(params, this.webPush, {
          endpoint: sub.endpoint,
          p256dh: sub.p256dh,
          auth: sub.auth,
        }),
      ),
    ]);
  }

  /** Logged for a notification that quiet hours blocked before any channel/device lookup happened. */
  async logSuppressed(params: {
    userId: string;
    category: string;
    scheduledNotificationId?: string;
  }): Promise<void> {
    await this.prisma.notificationDeliveryLog.create({
      data: {
        userId: params.userId,
        category: params.category,
        scheduledNotificationId: params.scheduledNotificationId,
        channel: null,
        status: 'suppressed_quiet_hours',
      },
    });
  }

  private async sendAndLog(
    params: DeliverToUserParams,
    adapter: {
      channel: NotificationChannel;
      send: (target: unknown, message: PushMessage) => Promise<PushSendResult>;
    },
    target: unknown,
  ): Promise<void> {
    let result: PushSendResult;
    try {
      result = await adapter.send(target, params.message);
    } catch (err) {
      // A channel throwing (vs. returning {delivered:false}) is still just a
      // failed delivery attempt, never a reason to fail the whole fan-out.
      result = { delivered: false, error: (err as Error).message };
    }

    try {
      await this.prisma.notificationDeliveryLog.create({
        data: {
          userId: params.userId,
          category: params.category,
          scheduledNotificationId: params.scheduledNotificationId,
          channel: adapter.channel,
          status: result.delivered ? 'delivered' : 'failed',
          deliveredAt: result.delivered ? new Date() : null,
          errorMessage: result.error,
        },
      });
    } catch (err) {
      // Logging must never be the reason a real delivery attempt "fails".
      this.logger.error(
        `Failed to write delivery log for user ${params.userId}, category ${params.category}: ${(err as Error).message}`,
      );
    }
  }
}
