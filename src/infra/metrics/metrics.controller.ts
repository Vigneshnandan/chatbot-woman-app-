import { Controller, Get, Header } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { contentType as prometheusContentType } from 'prom-client';
import { Public } from '../../common/decorators/public.decorator';
import { MetricsService } from './metrics.service';

/**
 * Prometheus scrape endpoint. `@Public()` like the health probes — a
 * scraper doesn't carry a JWT — but this must be network-restricted in any
 * real deployment (firewalled to the scraper, never exposed to the public
 * internet): request-duration histograms can leak information about which
 * routes exist and roughly how much traffic each gets, which is more than a
 * liveness probe reveals. Excluded from Swagger (`@ApiExcludeController`) —
 * this is an ops endpoint, not part of the public API surface.
 */
@ApiExcludeController()
@SkipThrottle()
@Public()
@Controller('metrics')
export class MetricsController {
  constructor(private readonly metrics: MetricsService) {}

  @Get()
  @Header('Content-Type', prometheusContentType)
  async get(): Promise<string> {
    return this.metrics.metricsText();
  }
}
