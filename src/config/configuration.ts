import { registerAs } from '@nestjs/config';
import { validateEnv } from './env.validation';

/**
 * Strongly-typed, namespaced config derived from the validated environment.
 *
 * We run {@link validateEnv} here (not raw `process.env`) so every value below
 * already has zod defaults applied and is fully transformed — e.g.
 * `CORS_ORIGINS` is an array, `PORT` a number, `LOG_PRETTY` a boolean. Reading
 * `process.env` directly would leave unset optionals `undefined` and unparsed
 * strings unconverted. If the environment is invalid this throws the same
 * readable, multi-line error at boot.
 */
const env = validateEnv(process.env);

export const appConfig = registerAs('app', () => ({
  nodeEnv: env.NODE_ENV,
  port: env.PORT,
  isProduction: env.NODE_ENV === 'production',
  isTest: env.NODE_ENV === 'test',
  apiPrefix: 'api/v1',
  docsPath: 'api/docs',
  trustProxyHops: env.TRUST_PROXY_HOPS,
}));

export const logConfig = registerAs('log', () => ({
  level: env.LOG_LEVEL,
  pretty: env.LOG_PRETTY,
}));

export const databaseConfig = registerAs('database', () => ({
  url: env.DATABASE_URL,
}));

export const redisConfig = registerAs('redis', () => ({
  url: env.REDIS_URL,
}));

export const jwtConfig = registerAs('jwt', () => ({
  accessSecret: env.JWT_ACCESS_SECRET,
  refreshSecret: env.JWT_REFRESH_SECRET,
  accessTtl: env.JWT_ACCESS_TTL,
  refreshTtl: env.JWT_REFRESH_TTL,
}));

export const corsConfig = registerAs('cors', () => ({
  origins: env.CORS_ORIGINS,
}));

export const rateLimitConfig = registerAs('rateLimit', () => ({
  global: { ttl: env.RATE_LIMIT_TTL, limit: env.RATE_LIMIT_LIMIT },
  auth: { ttl: env.AUTH_RATE_LIMIT_TTL, limit: env.AUTH_RATE_LIMIT_LIMIT },
}));

export const pushConfig = registerAs('push', () => ({
  fcm: {
    projectId: env.FCM_PROJECT_ID,
    clientEmail: env.FCM_CLIENT_EMAIL,
    privateKey: env.FCM_PRIVATE_KEY,
    enabled: Boolean(env.FCM_PROJECT_ID && env.FCM_CLIENT_EMAIL),
  },
  vapid: {
    publicKey: env.VAPID_PUBLIC_KEY,
    privateKey: env.VAPID_PRIVATE_KEY,
    subject: env.VAPID_SUBJECT,
    enabled: Boolean(env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY),
  },
}));

export const authConfig = registerAs('auth', () => ({
  google: {
    clientId: env.GOOGLE_CLIENT_ID,
    enabled: Boolean(env.GOOGLE_CLIENT_ID),
  },
  passwordReset: {
    ttlMinutes: env.PASSWORD_RESET_TTL_MINUTES,
    urlBase: env.PASSWORD_RESET_URL_BASE,
  },
  accountDeletionSlaDays: env.ACCOUNT_DELETION_SLA_DAYS,
}));

export const cyclePredictionConfig = registerAs('cyclePrediction', () => ({
  windowSize: env.CYCLE_PREDICTION_WINDOW_SIZE,
}));

export const loginThrottleConfig = registerAs('loginThrottle', () => ({
  maxAttempts: env.LOGIN_MAX_ATTEMPTS,
  attemptWindowSeconds: env.LOGIN_ATTEMPT_WINDOW_SECONDS,
  lockoutBaseSeconds: env.LOGIN_LOCKOUT_BASE_SECONDS,
  lockoutMaxSeconds: env.LOGIN_LOCKOUT_MAX_SECONDS,
}));

export const journalConfig = registerAs('journal', () => ({
  photoStorageDir: env.JOURNAL_PHOTO_STORAGE_DIR,
}));

export const configFactories = [
  appConfig,
  logConfig,
  databaseConfig,
  redisConfig,
  jwtConfig,
  corsConfig,
  rateLimitConfig,
  pushConfig,
  authConfig,
  cyclePredictionConfig,
  loginThrottleConfig,
  journalConfig,
];
