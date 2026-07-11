import type { ConfigService } from '@nestjs/config';
import { randomUUID } from 'node:crypto';
import type { Params } from 'nestjs-pino';
import type { IncomingMessage } from 'node:http';
import { REQUEST_ID_HEADER, REQUEST_ID_PROP } from '../constants';

/**
 * Builds the nestjs-pino configuration from validated config.
 *
 * Privacy note: reproductive-health data must never hit the logs. We redact
 * common secret/PII-bearing headers and body fields defensively here; module
 * code should additionally avoid logging health payloads. In production, logs
 * are pure JSON (pretty-printing disabled).
 */
export function buildLoggerParams(config: ConfigService): Params {
  const level = config.getOrThrow<string>('log.level');
  const pretty = config.getOrThrow<boolean>('log.pretty');

  return {
    pinoHttp: {
      level,
      // Correlate every log line with the request id set by the middleware.
      // Falls back to a fresh UUID if pino-http runs before the middleware,
      // and stamps it back onto the request so both agree.
      genReqId: (req: IncomingMessage) => {
        const holder = req as IncomingMessage & Record<string, unknown>;
        const existing = holder[REQUEST_ID_PROP];
        if (typeof existing === 'string' && existing.length > 0) {
          return existing;
        }
        const generated = randomUUID();
        holder[REQUEST_ID_PROP] = generated;
        return generated;
      },
      customProps: (req: IncomingMessage) => ({
        requestId: (req as IncomingMessage & Record<string, unknown>)[
          REQUEST_ID_PROP
        ],
      }),
      // Keep health probes out of the request log to reduce noise.
      autoLogging: {
        ignore: (req: IncomingMessage) =>
          req.url === '/health' || req.url === '/ready',
      },
      redact: {
        paths: [
          'req.headers.authorization',
          'req.headers.cookie',
          `req.headers["${REQUEST_ID_HEADER}"]`,
          'res.headers["set-cookie"]',
          'req.body.password',
          'req.body.newPassword',
          'req.body.currentPassword',
          'req.body.token',
          'req.body.refreshToken',
        ],
        remove: true,
      },
      transport: pretty
        ? {
            target: 'pino-pretty',
            options: {
              singleLine: true,
              translateTime: 'SYS:standard',
              ignore: 'pid,hostname',
            },
          }
        : undefined,
    },
  };
}
