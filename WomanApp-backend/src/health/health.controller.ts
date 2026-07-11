import { Controller, Get } from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import {
  HealthCheck,
  HealthCheckResult,
  HealthCheckService,
} from '@nestjs/terminus';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Public } from '../common/decorators/public.decorator';
import { PostgresHealthIndicator } from './indicators/postgres.health';
import { RedisHealthIndicator } from './indicators/redis.health';

/**
 * Kubernetes/orchestrator-style probes.
 *
 * - `/health` is a cheap *liveness* probe: is the process up and serving? It
 *   never touches dependencies, so a slow DB doesn't cause pod restarts.
 * - `/ready` is a *readiness* probe: are all dependencies (Postgres, Redis)
 *   reachable? Load balancers use it to decide whether to route traffic.
 *
 * Both skip rate limiting and are `@Public()` — orchestrators can't
 * authenticate, and these endpoints carry no sensitive data.
 */
@ApiTags('health')
@SkipThrottle()
@Public()
@Controller()
export class HealthController {
  constructor(
    private readonly health: HealthCheckService,
    private readonly postgres: PostgresHealthIndicator,
    private readonly redis: RedisHealthIndicator,
  ) {}

  @Get('health')
  @HealthCheck()
  @ApiOperation({
    summary: 'Liveness probe — process is up (no dependencies).',
  })
  @ApiOkResponse({ description: 'Process is alive.' })
  liveness(): { status: 'ok'; uptime: number; timestamp: string } {
    return {
      status: 'ok',
      uptime: process.uptime(),
      timestamp: new Date().toISOString(),
    };
  }

  @Get('ready')
  @HealthCheck()
  @ApiOperation({
    summary: 'Readiness probe — Postgres and Redis connectivity.',
  })
  @ApiOkResponse({ description: 'All dependencies reachable.' })
  readiness(): Promise<HealthCheckResult> {
    return this.health.check([
      () => this.postgres.isHealthy('postgres'),
      () => this.redis.isHealthy('redis'),
    ]);
  }
}
