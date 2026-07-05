import 'reflect-metadata';
import { ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';
import { Logger as PinoLogger } from 'nestjs-pino';

import { AppModule } from './app.module';

async function bootstrap(): Promise<void> {
  // Buffer logs until the pino logger is wired in, so early boot logs use it too.
  const app = await NestFactory.create(AppModule, { bufferLogs: true });

  const config = app.get(ConfigService);
  const logger = app.get(PinoLogger);
  app.useLogger(logger);

  const port = config.getOrThrow<number>('app.port');
  const apiPrefix = config.getOrThrow<string>('app.apiPrefix');
  const docsPath = config.getOrThrow<string>('app.docsPath');
  const isProduction = config.getOrThrow<boolean>('app.isProduction');
  const corsOrigins = config.getOrThrow<string[]>('cors.origins');

  // Security headers. Relax CSP only enough to let Swagger UI load its assets.
  app.use(
    helmet({
      contentSecurityPolicy: isProduction ? undefined : false,
    }),
  );

  // CORS restricted to the configured web-origin allowlist.
  app.enableCors({
    origin: corsOrigins,
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Request-Id'],
  });

  // Versioned REST API under /api/v1 (the version lives in the prefix), but
  // keep the orchestrator probes at the root so they're stable across versions.
  app.setGlobalPrefix(apiPrefix, {
    exclude: ['health', 'ready'],
  });

  // DTO validation on every endpoint: strip unknown props, reject extras,
  // and transform payloads into typed DTO instances.
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: true },
    }),
  );

  // Terminate in-flight work cleanly on SIGTERM/SIGINT (closes DB/Redis).
  app.enableShutdownHooks();

  // OpenAPI / Swagger, auto-generated from decorators.
  const swaggerConfig = new DocumentBuilder()
    .setTitle("Women's Wellness Super App API")
    .setDescription(
      'Unified backend serving the Android and web clients. All endpoints are ' +
        'versioned under /api/v1 and return the { code, message, details } ' +
        'error envelope on failure.',
    )
    .setVersion('1.0')
    .addBearerAuth(
      { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
      'access-token',
    )
    .build();
  const document = SwaggerModule.createDocument(app, swaggerConfig);
  SwaggerModule.setup(docsPath, app, document, {
    swaggerOptions: { persistAuthorization: true },
  });

  await app.listen(port);
  logger.log(
    `API listening on http://localhost:${port} ` +
      `(prefix /${apiPrefix}, docs /${docsPath})`,
    'Bootstrap',
  );
}

void bootstrap();
