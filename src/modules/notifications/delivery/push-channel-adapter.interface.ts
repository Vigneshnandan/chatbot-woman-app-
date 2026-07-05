import type { NotificationChannel } from '@prisma/client';

export interface PushMessage {
  title: string;
  body: string;
  /** Passed through to the client so it can correlate a tap/open back to the delivery-log row (see devices' data.deliveryLogId convention). */
  data?: Record<string, string>;
}

export interface PushSendResult {
  delivered: boolean;
  error?: string;
}

/**
 * Common interface every delivery channel implements, so the delivery
 * service (and the processor that drives it) never branches on channel
 * type — it just iterates registered adapters.
 */
export interface PushChannelAdapter {
  readonly channel: NotificationChannel;
  /** `target` is channel-specific: an FCM token, or a Web Push subscription. */
  send(target: unknown, message: PushMessage): Promise<PushSendResult>;
}
