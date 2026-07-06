import { Injectable, NestMiddleware } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import { MetricsService } from './metrics.service';
import { normalizeRoute } from './route-normalizer';

/**
 * Records HTTP request duration/count on the response's `finish` event —
 * deliberately middleware, not an interceptor: `finish` fires after
 * everything (including the global exception filter) has run and
 * `res.statusCode` is guaranteed to hold the true final status, whether the
 * request succeeded or an exception was thrown and mapped to an error
 * response. An interceptor's error branch only sees the exception object,
 * not the status the filter eventually assigns it.
 *
 * Uses `req.originalUrl`, not `req.path`: this middleware is registered via
 * `consumer.apply(...).forRoutes('*')` (see AppModule), which Express
 * mounts as a sub-router at the wildcard — inside that mount, `req.path`
 * and `req.url` are relative *to the mount point*, which for a `'*'` match
 * collapses to `/` for literally every request. `req.originalUrl` is the
 * one property that stays the true, full incoming path regardless of any
 * mounting. Getting this wrong doesn't error or throw — it silently makes
 * every request report under the same `route="/"` label, which is why this
 * needs an explicit comment: it looks like ordinary Express middleware code
 * and passes a casual read.
 */
@Injectable()
export class MetricsMiddleware implements NestMiddleware {
  constructor(private readonly metrics: MetricsService) {}

  use(req: Request, res: Response, next: NextFunction): void {
    const path = req.originalUrl.split('?')[0];

    // /metrics itself and the liveness/readiness probes are polled far more
    // often than real traffic and add nothing to p95/error-rate analysis —
    // excluding them keeps the metric's own cardinality/volume meaningful.
    if (path === '/metrics' || path === '/health' || path === '/ready') {
      next();
      return;
    }

    const startedAt = process.hrtime.bigint();
    res.on('finish', () => {
      const durationSeconds = Number(process.hrtime.bigint() - startedAt) / 1e9;
      const labels = {
        method: req.method,
        route: normalizeRoute(path),
        status_code: String(res.statusCode),
      };
      this.metrics.httpRequestDuration.observe(labels, durationSeconds);
      this.metrics.httpRequestsTotal.inc(labels);
    });

    next();
  }
}
