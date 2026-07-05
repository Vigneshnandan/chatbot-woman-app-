import { Global, Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { configFactories } from './configuration';
import { validateEnv } from './env.validation';

/**
 * Centralized configuration.
 *
 * - Loads `.env` (dev) and validates the whole environment with zod at boot.
 * - Exposes namespaced, typed config via the standard `ConfigService`.
 * - `isGlobal` so every module can inject `ConfigService` without re-importing.
 */
@Global()
@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      cache: true,
      // `.env` is only present in local dev; in containers/prod the values are
      // injected as real environment variables. `ignoreEnvFile` off is fine —
      // a missing file simply means nothing extra is layered in.
      envFilePath: ['.env'],
      expandVariables: true,
      load: configFactories,
      validate: validateEnv,
    }),
  ],
})
export class AppConfigModule {}
