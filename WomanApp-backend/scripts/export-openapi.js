#!/usr/bin/env node
/**
 * Export the OpenAPI spec to openapi.json at the repo root.
 *
 * Boots the NestJS app without binding to a port, generates the same
 * SwaggerModule document that /api/docs serves at runtime, and writes it as
 * JSON. Run this after any endpoint change:
 *
 *   npm run build && node scripts/export-openapi.js
 *
 * The output file is committed so CI and downstream code-gen tools have a
 * stable, version-controlled snapshot of the API surface.
 */

'use strict';

process.env.NODE_ENV ??= 'development';

// Minimal env so the app boots without a real .env — mirrors what the e2e
// suite does. DATABASE_URL / REDIS_URL don't need to point at real services
// because we never call app.listen(); we just need the module graph to wire up.
process.env.DATABASE_URL ??=
  'postgresql://womanapp:womanapp@localhost:5432/womanapp?schema=public';
process.env.REDIS_URL ??= 'redis://localhost:6379';
process.env.JWT_ACCESS_SECRET ??= 'x'.repeat(32);
process.env.JWT_REFRESH_SECRET ??= 'y'.repeat(32);
process.env.LOG_LEVEL = 'silent';

const path = require('path');
const fs = require('fs');

async function main() {
  // Use the compiled JS output — run `npm run build` first.
  const { NestFactory } = require('@nestjs/core');
  const { DocumentBuilder, SwaggerModule } = require('@nestjs/swagger');
  const { AppModule } = require('../dist/app.module');

  const app = await NestFactory.create(AppModule, {
    logger: false,
    bufferLogs: false,
  });

  app.setGlobalPrefix('api/v1', { exclude: ['health', 'ready', 'metrics'] });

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

  await app.close();

  const outPath = path.resolve(__dirname, '..', 'openapi.json');
  fs.writeFileSync(outPath, JSON.stringify(document, null, 2) + '\n');
  console.log(`OpenAPI spec written to ${outPath}`);
  console.log(
    `  paths: ${Object.keys(document.paths ?? {}).length}, ` +
      `schemas: ${Object.keys(document.components?.schemas ?? {}).length}`,
  );
}

main().catch((err) => {
  console.error('export-openapi failed:', err);
  process.exit(1);
});
