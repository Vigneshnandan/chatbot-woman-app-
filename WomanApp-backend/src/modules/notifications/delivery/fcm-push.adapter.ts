import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NotificationChannel } from '@prisma/client';
import type { App } from 'firebase-admin/app';
import { cert, initializeApp } from 'firebase-admin/app';
import { getMessaging } from 'firebase-admin/messaging';
import type {
  PushChannelAdapter,
  PushMessage,
  PushSendResult,
} from './push-channel-adapter.interface';

/**
 * FCM adapter for Android push. Mirrors the "absent keys => no-op" pattern
 * established for Google Sign-In (Phase 3) and the VAPID adapter below: with
 * no FCM credentials configured, `send()` logs instead of throwing, so local
 * dev and CI never need real Firebase credentials.
 */
@Injectable()
export class FcmPushAdapter implements PushChannelAdapter {
  readonly channel = NotificationChannel.fcm;
  private readonly logger = new Logger(FcmPushAdapter.name);
  private app: App | null = null;
  private readonly enabled: boolean;

  constructor(private readonly config: ConfigService) {
    const fcm = this.config.getOrThrow<{
      projectId: string;
      clientEmail: string;
      privateKey: string;
      enabled: boolean;
    }>('push.fcm');
    this.enabled = fcm.enabled;
    if (this.enabled) {
      this.app = initializeApp(
        {
          credential: cert({
            projectId: fcm.projectId,
            clientEmail: fcm.clientEmail,
            // .env stores literal "\n" sequences; PEM keys need real newlines.
            privateKey: fcm.privateKey.replace(/\\n/g, '\n'),
          }),
        },
        'fcm-push-adapter',
      );
    }
  }

  /** `target` is an FCM registration token (device_tokens.fcm_token). */
  async send(target: unknown, message: PushMessage): Promise<PushSendResult> {
    const token = String(target);
    if (!this.enabled || !this.app) {
      // Never log the actual title/body — see ConsolePushAdapter for why.
      this.logger.log(
        `[fcm-noop] fired (category=${message.data?.category ?? 'unknown'}, ` +
          `titleLength=${message.title.length}, bodyLength=${message.body.length})`,
      );
      return { delivered: true };
    }

    try {
      await getMessaging(this.app).send({
        token,
        notification: { title: message.title, body: message.body },
        data: message.data,
      });
      return { delivered: true };
    } catch (err) {
      return { delivered: false, error: (err as Error).message };
    }
  }
}
