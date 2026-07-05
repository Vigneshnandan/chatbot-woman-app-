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
    this.logger.log(`[console-push] ${message.title}: ${message.body}`);
    await Promise.resolve();
    return { delivered: true };
  }
}
