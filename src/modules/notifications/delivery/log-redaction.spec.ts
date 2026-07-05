import { Logger } from '@nestjs/common';
import { ConsolePushAdapter } from './console-push.adapter';
import { FcmPushAdapter } from './fcm-push.adapter';
import { WebPushAdapter } from './web-push.adapter';
import type { PushMessage } from './push-channel-adapter.interface';

/**
 * Proves the Phase 10 privacy requirement — "no health data ever appears in
 * logs" — against a real regression found during the audit: the no-op push
 * adapters (which run whenever a user has no registered device, or FCM/VAPID
 * keys are absent — i.e. every local/dev environment) used to log the
 * notification's `title`/`body` verbatim. Those fields carry caller-supplied,
 * potentially health-related content — e.g. `calendar.service.ts` passes a
 * calendar event's free-text `description` straight through as the body, and
 * a health-app calendar entry can plausibly read like "Discuss abnormal Pap
 * smear results".
 *
 * Pino's `redact` config (logger.config.ts) only strips known JSON paths on
 * structured request/response objects — it can't touch a plain string built
 * via template-literal interpolation, which is exactly what these adapters
 * used to do. The only real fix is not interpolating the content into the
 * log message at all, which is what's asserted here.
 */
describe('push adapters never log message content (log-redaction)', () => {
  const sensitiveTitle = 'Gynecologist appointment';
  const sensitiveBody = 'Discuss abnormal Pap smear results with Dr. Rao';
  const message: PushMessage = {
    title: sensitiveTitle,
    body: sensitiveBody,
    data: { category: 'custom_event_reminder', scheduledNotificationId: 'x' },
  };

  function captureLogCalls(): string[] {
    const calls: string[] = [];
    jest.spyOn(Logger.prototype, 'log').mockImplementation((...args) => {
      calls.push(args.map(String).join(' '));
      return undefined as unknown as void;
    });
    return calls;
  }

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('ConsolePushAdapter never logs title/body content', async () => {
    const calls = captureLogCalls();
    await new ConsolePushAdapter().send('irrelevant', message);

    expect(calls.length).toBeGreaterThan(0);
    for (const line of calls) {
      expect(line).not.toContain(sensitiveTitle);
      expect(line).not.toContain(sensitiveBody);
      expect(line).not.toContain('Pap smear');
    }
  });

  it('FcmPushAdapter never logs title/body content in no-op mode', async () => {
    const calls = captureLogCalls();
    const config = {
      getOrThrow: () => ({
        projectId: '',
        clientEmail: '',
        privateKey: '',
        enabled: false,
      }),
    };
    await new FcmPushAdapter(config as never).send('fake-token', message);

    expect(calls.length).toBeGreaterThan(0);
    for (const line of calls) {
      expect(line).not.toContain(sensitiveTitle);
      expect(line).not.toContain(sensitiveBody);
      expect(line).not.toContain('Pap smear');
    }
  });

  it('WebPushAdapter never logs title/body content in no-op mode', async () => {
    const calls = captureLogCalls();
    const config = {
      getOrThrow: () => ({
        publicKey: '',
        privateKey: '',
        subject: '',
        enabled: false,
      }),
    };
    await new WebPushAdapter(config as never).send(
      { endpoint: 'https://example.com', p256dh: 'x', auth: 'y' },
      message,
    );

    expect(calls.length).toBeGreaterThan(0);
    for (const line of calls) {
      expect(line).not.toContain(sensitiveTitle);
      expect(line).not.toContain(sensitiveBody);
      expect(line).not.toContain('Pap smear');
    }
  });
});
