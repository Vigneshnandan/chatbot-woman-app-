import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';

process.env.NODE_ENV = 'test';
process.env.DATABASE_URL ??=
  'postgresql://womanapp:womanapp@localhost:5432/womanapp?schema=public';
process.env.REDIS_URL ??= 'redis://localhost:6379';
process.env.JWT_ACCESS_SECRET = 'x'.repeat(32);
process.env.JWT_REFRESH_SECRET = 'y'.repeat(32);
process.env.LOG_LEVEL = 'silent';

import { AppModule } from '../src/app.module';
import { AllExceptionsFilter } from '../src/common/filters/all-exceptions.filter';

jest.setTimeout(30_000);

describe('Observability — /metrics (e2e)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const moduleRef: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    // Mirrors main.ts's setGlobalPrefix exactly, including the 'metrics'
    // exclusion — /metrics must be reachable at the root, not /api/v1/metrics.
    app.setGlobalPrefix('api/v1', { exclude: ['health', 'ready', 'metrics'] });
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    app.useGlobalFilters(new AllExceptionsFilter());
    await app.init();
  });

  afterAll(async () => {
    await app?.close();
  });

  const api = () => request(app.getHttpServer());

  it('serves Prometheus-format metrics at the root, unauthenticated', async () => {
    const res = await api().get('/metrics').expect(200);
    expect(res.headers['content-type']).toContain('text/plain');
    expect(res.text).toContain('# HELP http_request_duration_seconds');
    expect(res.text).toContain('# HELP bullmq_queue_jobs');
    // Default Node.js process metrics (from prom-client's collectDefaultMetrics).
    expect(res.text).toContain('process_cpu_user_seconds_total');
  });

  it('records HTTP request duration/count for a real request, labeled by normalized route', async () => {
    await api().get('/api/v1/notifications/preferences').expect(401);

    const res = await api().get('/metrics').expect(200);
    expect(res.text).toMatch(
      /http_requests_total\{method="GET",route="\/api\/v1\/notifications\/preferences",status_code="401"\} \d+/,
    );
  });

  it('reports BullMQ queue depth gauges for every monitored queue', async () => {
    const res = await api().get('/metrics').expect(200);
    for (const queue of ['account-purge', 'data-export', 'notifications']) {
      expect(res.text).toContain(`queue="${queue}"`);
    }
  });

  it('excludes /health, /ready, and /metrics itself from the HTTP metric (avoids probe/scrape noise)', async () => {
    await api().get('/health').expect(200);
    const res = await api().get('/metrics').expect(200);
    expect(res.text).not.toMatch(/route="\/health"/);
    expect(res.text).not.toMatch(/route="\/metrics"/);
  });
});
