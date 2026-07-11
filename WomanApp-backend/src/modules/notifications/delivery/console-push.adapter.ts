import { Injectable, Logger } from '@nestjs/common';
import { NotificationChannel } from '@prisma/client';
import type {
  PushChannelAdapter,
  PushMessage,
  PushSendResult,
} from './push-channel-adapter.interface';

/**
 * Dev/no-op fallback: used when a user has no registered devices for any
 * channel (so the notification's firing is still observable/loggable), and
 * conceptually mirrors the console mailer from Phase 3.
 */
@Injectable()
export class ConsolePushAdapter implements PushChannelAdapter {
  readonly channel = NotificationChannel.console;
  private readonly logger = new Logger(ConsolePushAdapter.name);

  async send(_target: unknown, message: PushMessage): Promise<PushSendResult> {
    // Never log the actual title/body: both can carry user-authored,
    // potentially health-related content (e.g. a calendar event description
    // or routine name) — only safe, opaque metadata is logged here.
    this.logger.log(
      `[console-push] fired (category=${message.data?.category ?? 'unknown'}, ` +
        `titleLength=${message.title.length}, bodyLength=${message.body.length})`,
    );
    await Promise.resolve();
    return { delivered: true };
  }
}
