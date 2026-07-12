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
const getEnv = () => validateEnv(process.env);

export const appConfig = registerAs('app', () => ({
  nodeEnv: getEnv().NODE_ENV,
  port: getEnv().PORT,
  isProduction: getEnv().NODE_ENV === 'production',
  isTest: getEnv().NODE_ENV === 'test',
  apiPrefix: 'api/v1',
  docsPath: 'api/docs',
  trustProxyHops: getEnv().TRUST_PROXY_HOPS,
}));

export const logConfig = registerAs('log', () => ({
  level: getEnv().LOG_LEVEL,
  pretty: getEnv().LOG_PRETTY,
}));

export const databaseConfig = registerAs('database', () => ({
  url: getEnv().DATABASE_URL,
}));

export const redisConfig = registerAs('redis', () => ({
  url: getEnv().REDIS_URL,
}));

export const jwtConfig = registerAs('jwt', () => ({
  accessSecret: getEnv().JWT_ACCESS_SECRET,
  refreshSecret: getEnv().JWT_REFRESH_SECRET,
  accessTtl: getEnv().JWT_ACCESS_TTL,
  refreshTtl: getEnv().JWT_REFRESH_TTL,
}));

export const corsConfig = registerAs('cors', () => ({
  origins: getEnv().CORS_ORIGINS,
}));

export const rateLimitConfig = registerAs('rateLimit', () => ({
  global: { ttl: getEnv().RATE_LIMIT_TTL, limit: getEnv().RATE_LIMIT_LIMIT },
  auth: {
    ttl: getEnv().AUTH_RATE_LIMIT_TTL,
    limit: getEnv().AUTH_RATE_LIMIT_LIMIT,
  },
  chatbot: {
    ttl: getEnv().CHATBOT_RATE_LIMIT_TTL,
    limit: getEnv().CHATBOT_RATE_LIMIT_LIMIT,
  },
}));

export const pushConfig = registerAs('push', () => ({
  fcm: {
    projectId: getEnv().FCM_PROJECT_ID,
    clientEmail: getEnv().FCM_CLIENT_EMAIL,
    privateKey: getEnv().FCM_PRIVATE_KEY,
    enabled: Boolean(getEnv().FCM_PROJECT_ID && getEnv().FCM_CLIENT_EMAIL),
  },
  vapid: {
    publicKey: getEnv().VAPID_PUBLIC_KEY,
    privateKey: getEnv().VAPID_PRIVATE_KEY,
    subject: getEnv().VAPID_SUBJECT,
    enabled: Boolean(getEnv().VAPID_PUBLIC_KEY && getEnv().VAPID_PRIVATE_KEY),
  },
}));

export const authConfig = registerAs('auth', () => ({
  google: {
    clientId: getEnv().GOOGLE_CLIENT_ID,
    enabled: Boolean(getEnv().GOOGLE_CLIENT_ID),
  },
  passwordReset: {
    ttlMinutes: getEnv().PASSWORD_RESET_TTL_MINUTES,
    urlBase: getEnv().PASSWORD_RESET_URL_BASE,
  },
  accountDeletionSlaDays: getEnv().ACCOUNT_DELETION_SLA_DAYS,
}));

export const cyclePredictionConfig = registerAs('cyclePrediction', () => ({
  windowSize: getEnv().CYCLE_PREDICTION_WINDOW_SIZE,
}));

export const loginThrottleConfig = registerAs('loginThrottle', () => ({
  maxAttempts: getEnv().LOGIN_MAX_ATTEMPTS,
  attemptWindowSeconds: getEnv().LOGIN_ATTEMPT_WINDOW_SECONDS,
  lockoutBaseSeconds: getEnv().LOGIN_LOCKOUT_BASE_SECONDS,
  lockoutMaxSeconds: getEnv().LOGIN_LOCKOUT_MAX_SECONDS,
}));

export const journalConfig = registerAs('journal', () => ({
  photoStorageDir: getEnv().JOURNAL_PHOTO_STORAGE_DIR,
}));

export const chatbotConfig = registerAs('chatbot', () => ({
  enabled: getEnv().CHATBOT_ENABLED,
  tier2Enabled: getEnv().CHATBOT_TIER_2_ENABLED,
  primaryModel: getEnv().CHATBOT_PRIMARY_MODEL,
  fallbackModel: getEnv().CHATBOT_FALLBACK_MODEL,
  groqApiKey: getEnv().GROQ_API_KEY,
  geminiApiKey: getEnv().GEMINI_API_KEY,
  sentryDsn: getEnv().SENTRY_DSN,
  langSmithApiKey: getEnv().LANGSMITH_API_KEY,
  langSmithProject: getEnv().LANGSMITH_PROJECT,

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
  chatbotConfig,
];
