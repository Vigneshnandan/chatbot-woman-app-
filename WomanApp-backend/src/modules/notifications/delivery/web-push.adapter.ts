import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NotificationChannel } from '@prisma/client';
import * as webpush from 'web-push';
import type {
  PushChannelAdapter,
  PushMessage,
  PushSendResult,
} from './push-channel-adapter.interface';

export interface WebPushTarget {
  endpoint: string;
  p256dh: string;
  auth: string;
}

/** VAPID Web Push adapter for browsers — same absent-keys-=>no-op pattern as {@link FcmPushAdapter}. */
@Injectable()
export class WebPushAdapter implements PushChannelAdapter {
  readonly channel = NotificationChannel.web_push;
  private readonly logger = new Logger(WebPushAdapter.name);
  private readonly enabled: boolean;

  constructor(config: ConfigService) {
    const vapid = config.getOrThrow<{
      publicKey: string;
      privateKey: string;
      subject: string;
      enabled: boolean;
    }>('push.vapid');
    this.enabled = vapid.enabled;
    if (this.enabled) {
      webpush.setVapidDetails(vapid.subject, vapid.publicKey, vapid.privateKey);
    }
  }

  /** `target` is a Web Push subscription (endpoint + p256dh/auth keys). */
  async send(target: unknown, message: PushMessage): Promise<PushSendResult> {
    const subscription = target as WebPushTarget;
    if (!this.enabled) {
      // Never log the actual title/body — see ConsolePushAdapter for why.
      this.logger.log(
        `[web-push-noop] fired (category=${message.data?.category ?? 'unknown'}, ` +
          `titleLength=${message.title.length}, bodyLength=${message.body.length})`,
      );
      return { delivered: true };
    }

    try {
      await webpush.sendNotification(
        {
          endpoint: subscription.endpoint,
          keys: { p256dh: subscription.p256dh, auth: subscription.auth },
        },
        JSON.stringify({
          title: message.title,
          body: message.body,
          data: message.data,
        }),
      );
      return { delivered: true };
    } catch (err) {
      return { delivered: false, error: (err as Error).message };
    }
  }
}
