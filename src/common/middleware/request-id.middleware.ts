import { Injectable, NestMiddleware } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { REQUEST_ID_HEADER, REQUEST_ID_PROP } from '../constants';

/**
 * Assigns a correlation id to every request.
 *
 * - Honors an inbound `x-request-id` (e.g. from an upstream proxy / gateway)
 *   so traces span services; otherwise mints a UUID v4.
 * - Stashes it on `req.id` (picked up by pino-http) and echoes it back on the
 *   response so clients/log aggregators can correlate.
 */
@Injectable()
export class RequestIdMiddleware implements NestMiddleware {
  use(req: Request, res: Response, next: NextFunction): void {
    const inbound = req.headers[REQUEST_ID_HEADER];
    const requestId =
      (Array.isArray(inbound) ? inbound[0] : inbound) || randomUUID();

    (req as Request & Record<string, unknown>)[REQUEST_ID_PROP] = requestId;
    res.setHeader(REQUEST_ID_HEADER, requestId);
    next();
  }
}
