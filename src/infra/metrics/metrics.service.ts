import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Queue } from 'bullmq';
import * as client from 'prom-client';
import { parseRedisConnection } from '../queue/redis-connection.util';

/** Every queue this app schedules jobs on — kept in one place so a new queue can't silently go unmonitored. */
const MONITORED_QUEUES = [
  'account-purge',
  'data-export',
  'notifications',
] as const;

/**
 * Prometheus metrics registry for the app: HTTP request latency/count
 * (verifies the p95 < 300ms / < 800ms targets — see docs/observability.md),
 * and BullMQ queue depth (waiting/active/delayed/failed job counts).
 *
 * Queue depth uses `Gauge`'s lazy `collect()` hook rather than a background
 * poller: the counts are only computed when something actually scrapes
 * `/metrics`, so an idle app doesn't spend cycles polling Redis for numbers
 * nobody's reading. Uses its own raw BullMQ `Queue` instances (read-only —
 * only `getJobCounts()` is ever called) rather than `@InjectQueue`, so this
 * module doesn't need to import every feature module that owns a queue just
 * to observe it.
 */
@Injectable()
export class MetricsService implements OnModuleDestroy {
  readonly registry = new client.Registry();

  readonly httpRequestDuration: client.Histogram<
    'method' | 'route' | 'status_code'
  >;
  readonly httpRequestsTotal: client.Counter<
    'method' | 'route' | 'status_code'
  >;

  private readonly queues: Queue[];

  constructor(config: ConfigService) {
    client.collectDefaultMetrics({ register: this.registry });

    this.httpRequestDuration = new client.Histogram({
      name: 'http_request_duration_seconds',
      help: 'HTTP request duration in seconds, labeled by method/route/status_code.',
      labelNames: ['method', 'route', 'status_code'],
      // Bucket boundaries chosen around this project's own p95 targets
      // (< 0.3s standard, < 0.8s aggregation endpoints — see the Global
      // Context's performance targets) so those thresholds land on a bucket
      // edge exactly, rather than needing interpolation between buckets.
      buckets: [0.01, 0.05, 0.1, 0.2, 0.3, 0.5, 0.8, 1, 2, 5],
      registers: [this.registry],
    });

    this.httpRequestsTotal = new client.Counter({
      name: 'http_requests_total',
      help: 'Total HTTP requests, labeled by method/route/status_code — the basis for an error-rate alert (5xx / total).',
      labelNames: ['method', 'route', 'status_code'],
      registers: [this.registry],
    });

    const connection = parseRedisConnection(
      config.getOrThrow<string>('redis.url'),
    );
    this.queues = MONITORED_QUEUES.map(
      (name) => new Queue(name, { connection }),
    );
    const queues = this.queues;

    new client.Gauge({
      name: 'bullmq_queue_jobs',
      help: 'Current BullMQ job count per queue and state (waiting/active/delayed/failed/completed).',
      labelNames: ['queue', 'state'],
      registers: [this.registry],
      async collect() {
        const counts = await Promise.all(
          queues.map((queue) => queue.getJobCounts()),
        );
        counts.forEach((countsForQueue, i) => {
          const queueName = MONITORED_QUEUES[i];
          for (const [state, count] of Object.entries(countsForQueue)) {
            this.set({ queue: queueName, state }, count);
          }
        });
      },
    });
  }

  async metricsText(): Promise<string> {
    return this.registry.metrics();
  }

  get contentType(): string {
    return this.registry.contentType;
  }

  async onModuleDestroy(): Promise<void> {
    await Promise.all(this.queues.map((queue) => queue.close()));
  }
}
