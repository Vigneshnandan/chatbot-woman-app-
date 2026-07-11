import { z } from 'zod';

/**
 * Canonical schema for every environment variable the app consumes.
 *
 * This is validated once, at boot (see {@link validateEnv}). If anything is
 * missing or malformed the process exits before the Nest application is ever
 * constructed — we never run in a half-configured state.
 */

const booleanString = z
  .enum(['true', 'false'])
  .transform((value) => value === 'true');

const commaSeparatedList = z.string().transform((value) =>
  value
    .split(',')
    .map((item) => item.trim())
    .filter((item) => item.length > 0),
);

export const envSchema = z.object({
  // --- Core ---------------------------------------------------------------
  NODE_ENV: z
    .enum(['development', 'test', 'production'])
    .default('development'),
  PORT: z.coerce.number().int().positive().default(3000),

  // --- Logging ------------------------------------------------------------
  LOG_LEVEL: z
    .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
    .default('info'),
  LOG_PRETTY: booleanString.default('false'),

  // --- Datastores ---------------------------------------------------------
  DATABASE_URL: z.string().url(),
  REDIS_URL: z.string().url(),

  // --- JWT ----------------------------------------------------------------
  // Secrets must be non-trivial; enforce a minimum length so a placeholder
  // like "secret" cannot ship to any environment.
  JWT_ACCESS_SECRET: z.string().min(32),
  JWT_REFRESH_SECRET: z.string().min(32),
  JWT_ACCESS_TTL: z.string().default('15m'),
  JWT_REFRESH_TTL: z.string().default('30d'),

  // --- CORS ---------------------------------------------------------------
  CORS_ORIGINS: commaSeparatedList.default('http://localhost:3000'),

  // --- Reverse proxy trust --------------------------------------------------
  // Number of hops (reverse proxies/load balancers) to trust for
  // X-Forwarded-For / X-Forwarded-Proto. 0 (default) means "no trusted proxy
  // in front" — req.ip is the raw socket address, safe for local dev and any
  // deployment where the Node process is directly internet-facing. Set to 1
  // for the standard single-hop setup (nginx/ALB/Cloudflare in front of the
  // API) so req.ip reflects the real client, not the proxy — required for
  // per-IP rate limiting and audit-log IPs to mean anything once deployed.
  // Never set this higher than the actual number of proxies you control:
  // trusting an untrusted hop lets a client spoof X-Forwarded-For directly.
  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).default(0),

  // --- Rate limiting ------------------------------------------------------
  RATE_LIMIT_TTL: z.coerce.number().int().positive().default(60),
  RATE_LIMIT_LIMIT: z.coerce.number().int().positive().default(120),
  AUTH_RATE_LIMIT_TTL: z.coerce.number().int().positive().default(60),
  AUTH_RATE_LIMIT_LIMIT: z.coerce.number().int().positive().default(10),
  CHATBOT_RATE_LIMIT_TTL: z.coerce.number().int().positive().default(60),
  CHATBOT_RATE_LIMIT_LIMIT: z.coerce.number().int().positive().default(20),

  // --- Firebase Cloud Messaging (Android push) ----------------------------
  // Optional: absent keys => console/no-op push adapter is used.
  FCM_PROJECT_ID: z.string().optional().default(''),
  FCM_CLIENT_EMAIL: z.string().optional().default(''),
  FCM_PRIVATE_KEY: z.string().optional().default(''),

  // --- Web Push (VAPID) ---------------------------------------------------
  VAPID_PUBLIC_KEY: z.string().optional().default(''),
  VAPID_PRIVATE_KEY: z.string().optional().default(''),
  VAPID_SUBJECT: z.string().optional().default(''),

  // --- Google Sign-In -------------------------------------------------------
  // Optional: absent => POST /auth/google responds 503 (not configured) rather
  // than crashing at boot.
  GOOGLE_CLIENT_ID: z.string().optional().default(''),

  // --- Password reset ---------------------------------------------------------
  PASSWORD_RESET_TTL_MINUTES: z.coerce.number().int().positive().default(30),
  // Base URL the (console/dev, later SMTP) mailer builds the reset link
  // against; the raw single-use token is appended as a `?token=` query param.
  PASSWORD_RESET_URL_BASE: z
    .string()
    .url()
    .default('http://localhost:5173/reset-password'),

  // --- Account lifecycle (Phase 3 self-service deletion) -----------------------
  ACCOUNT_DELETION_SLA_DAYS: z.coerce.number().int().positive().default(30),

  // --- Cycle predictions (Phase 5) --------------------------------------------
  CYCLE_PREDICTION_WINDOW_SIZE: z.coerce.number().int().positive().default(6),

  // --- Login brute-force protection (per-IP and per-account, in Redis) --------
  LOGIN_MAX_ATTEMPTS: z.coerce.number().int().positive().default(5),
  LOGIN_ATTEMPT_WINDOW_SECONDS: z.coerce.number().int().positive().default(900),
  LOGIN_LOCKOUT_BASE_SECONDS: z.coerce.number().int().positive().default(30),
  LOGIN_LOCKOUT_MAX_SECONDS: z.coerce.number().int().positive().default(3600),

  // --- Journal photo storage (local-disk adapter) ------------------------------
  // Directory backing `LocalJournalStorageService`. `journal_entries.photo_key`
  // only ever stores a relative key (see prisma/schema.prisma) — never a full
  // path — resolved against this directory, so the deletion job can purge a
  // user's attachments without any path ever crossing the network boundary.
  JOURNAL_PHOTO_STORAGE_DIR: z.string().default('./data/journal-photos'),

  // --- AI Assistant (in-app chatbot) -------------------------------------------
  CHATBOT_ENABLED: booleanString,
  CHATBOT_TIER_2_ENABLED: booleanString,
  CHATBOT_PRIMARY_MODEL: z.string().default('llama-3.3-70b-versatile'),
  CHATBOT_FALLBACK_MODEL: z.string().default('gemini-2.0-flash-exp'),
  GROQ_API_KEY: z.string().optional().default(''),
  GEMINI_API_KEY: z.string().optional().default(''),
  SENTRY_DSN: z.string().optional().default(''),
  LANGSMITH_API_KEY: z.string().optional().default(''),
  LANGSMITH_PROJECT: z.string().optional().default('womanapp-chatbot'),
});

export type Env = z.infer<typeof envSchema>;

/**
 * Validate `process.env` against {@link envSchema}. Called by the Nest
 * ConfigModule `validate` hook. On failure it throws with a readable,
 * multi-line list of every offending variable so boot failures are diagnosable.
 */
export function validateEnv(config: Record<string, unknown>): Env {
  const result = envSchema.safeParse(config);

  if (!result.success) {
    const issues = result.error.issues
      .map(
        (issue) => `  - ${issue.path.join('.') || '(root)'}: ${issue.message}`,
      )
      .join('\n');
    throw new Error(
      `Invalid environment configuration. Fix the following and restart:\n${issues}`,
    );
  }

  return result.data;
}
