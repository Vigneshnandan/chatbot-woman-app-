import { validateEnv } from './env.validation';

/** Minimal valid environment used as a baseline for these tests. */
const baseEnv = {
  DATABASE_URL: 'postgresql://user:pass@localhost:5432/db',
  REDIS_URL: 'redis://localhost:6379',
  JWT_ACCESS_SECRET: 'a'.repeat(32),
  JWT_REFRESH_SECRET: 'b'.repeat(32),
  CHATBOT_ENABLED: 'false',
  CHATBOT_TIER_2_ENABLED: 'false',
};

describe('validateEnv', () => {
  it('accepts a minimal valid environment and applies defaults', () => {
    const env = validateEnv({ ...baseEnv });

    expect(env.NODE_ENV).toBe('development');
    expect(env.PORT).toBe(3000);
    expect(env.JWT_ACCESS_TTL).toBe('15m');
    // Comma-separated list transform yields a trimmed array.
    expect(env.CORS_ORIGINS).toEqual(['http://localhost:3000']);
  });

  it('coerces numeric strings to numbers', () => {
    const env = validateEnv({
      ...baseEnv,
      PORT: '8080',
      RATE_LIMIT_LIMIT: '5',
    });

    expect(env.PORT).toBe(8080);
    expect(env.RATE_LIMIT_LIMIT).toBe(5);
  });

  it('parses a comma-separated CORS allowlist and trims whitespace', () => {
    const env = validateEnv({
      ...baseEnv,
      CORS_ORIGINS: 'https://a.com, https://b.com ,https://c.com',
    });

    expect(env.CORS_ORIGINS).toEqual([
      'https://a.com',
      'https://b.com',
      'https://c.com',
    ]);
  });

  it('parses boolean-like strings for LOG_PRETTY', () => {
    expect(validateEnv({ ...baseEnv, LOG_PRETTY: 'true' }).LOG_PRETTY).toBe(
      true,
    );
    expect(validateEnv({ ...baseEnv, LOG_PRETTY: 'false' }).LOG_PRETTY).toBe(
      false,
    );
  });

  it('rejects a missing required variable', () => {
    const { DATABASE_URL: _omit, ...withoutDbUrl } = baseEnv;
    expect(() => validateEnv(withoutDbUrl)).toThrow(/DATABASE_URL/);
  });

  it('rejects a JWT secret shorter than 32 chars', () => {
    expect(() =>
      validateEnv({ ...baseEnv, JWT_ACCESS_SECRET: 'too-short' }),
    ).toThrow(/JWT_ACCESS_SECRET/);
  });

  it('rejects a malformed DATABASE_URL', () => {
    expect(() =>
      validateEnv({ ...baseEnv, DATABASE_URL: 'not-a-url' }),
    ).toThrow(/DATABASE_URL/);
  });

  it('rejects an out-of-range LOG_LEVEL', () => {
    expect(() => validateEnv({ ...baseEnv, LOG_LEVEL: 'loud' })).toThrow(
      /LOG_LEVEL/,
    );
  });
});
