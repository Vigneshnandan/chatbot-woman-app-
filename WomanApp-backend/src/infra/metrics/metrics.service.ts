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

@Injectable()
export class MetricsService implements OnModuleDestroy {
  readonly registry = new client.Registry();

  readonly httpRequestDuration: client.Histogram<
    'method' | 'route' | 'status_code'
  >;
  readonly httpRequestsTotal: client.Counter<
    'method' | 'route' | 'status_code'
  >;
  readonly chatbotMessagesTotal: client.Counter<'role'>;

  readonly chatbotRequestsTotal: client.Counter<
    'method' | 'route' | 'status_code'
  >;
  readonly chatbotRequestDuration: client.Histogram<
    'method' | 'route' | 'status_code'
  >;
  readonly chatbotLlmFallbackTotal: client.Counter<'model'>;
  readonly chatbotRateLimitHitsTotal: client.Counter<'route'>;

  private readonly queues: Queue[];
  private chatbotMetricsRegistered = false;

  constructor(config: ConfigService) {
    client.collectDefaultMetrics({ register: this.registry });

    this.httpRequestDuration = new client.Histogram({
      name: 'http_request_duration_seconds',
      help: 'HTTP request duration in seconds, labeled by method/route/status_code.',
      labelNames: ['method', 'route', 'status_code'],
      buckets: [0.01, 0.05, 0.1, 0.2, 0.3, 0.5, 0.8, 1, 2, 5],
      registers: [this.registry],
    });

    this.httpRequestsTotal = new client.Counter({
      name: 'http_requests_total',
      help: 'Total HTTP requests, labeled by method/route/status_code — the basis for an error-rate alert (5xx / total).',
      labelNames: ['method', 'route', 'status_code'],
      registers: [this.registry],
    });

    this.chatbotMessagesTotal = new client.Counter({
      name: 'chatbot_messages_total',
      help: 'Total chatbot messages persisted, labeled by message role.',
      labelNames: ['role'],
      registers: [this.registry],
    });

    this.chatbotRequestsTotal = new client.Counter({
      name: 'chatbot_requests_total',
      help: 'Total chatbot requests, labeled by method/route/status_code.',
      labelNames: ['method', 'route', 'status_code'],
      registers: [this.registry],
    });

    this.chatbotRequestDuration = new client.Histogram({
      name: 'chatbot_request_duration_seconds',
      help: 'Chatbot request duration in seconds.',
      labelNames: ['method', 'route', 'status_code'],
      buckets: [0.01, 0.05, 0.1, 0.2, 0.3, 0.5, 0.8, 1, 2, 5],
      registers: [this.registry],
    });

    this.chatbotLlmFallbackTotal = new client.Counter({
      name: 'chatbot_llm_fallback_total',
      help: 'Total LLM fallback invocations, labeled by model.',
      labelNames: ['model'],
      registers: [this.registry],
    });

    this.chatbotRateLimitHitsTotal = new client.Counter({
      name: 'chatbot_rate_limit_hits_total',
      help: 'Total chatbot rate-limit hits, labeled by route.',
      labelNames: ['route'],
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

  registerChatbotMetrics(): void {
    if (this.chatbotMetricsRegistered) {
      return;
    }
    this.chatbotMessagesTotal.inc({ role: 'user' }, 0);
    this.chatbotMessagesTotal.inc({ role: 'assistant' }, 0);
    this.chatbotMessagesTotal.inc({ role: 'system' }, 0);
    this.chatbotRequestsTotal.inc({ method: 'POST', route: '/chatbot/conversations/:id/messages', status_code: '200' }, 0);
    this.chatbotRequestsTotal.inc({ method: 'WS', route: '/ws/chatbot', status_code: '200' }, 0);
    this.chatbotLlmFallbackTotal.inc({ model: 'primary' }, 0);
    this.chatbotLlmFallbackTotal.inc({ model: 'fallback' }, 0);
    this.chatbotRateLimitHitsTotal.inc({ route: '/chatbot/conversations/:id/messages' }, 0);
    this.chatbotRateLimitHitsTotal.inc({ route: '/ws/chatbot' }, 0);
    this.chatbotMetricsRegistered = true;
  }

  get contentType(): string {
    return this.registry.contentType;
  }

  async onModuleDestroy(): Promise<void> {
    await Promise.all(this.queues.map((queue) => queue.close()));
  }
}
