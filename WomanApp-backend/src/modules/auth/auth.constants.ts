/** DI token for the pluggable mailer interface (see mailer/mailer.interface.ts). */
export const MAILER = Symbol('MAILER');

/** Seeded RBAC role every new account gets (see prisma/seed.ts). */
export const DEFAULT_ROLE = 'user';

/** Redis key prefixes for the login brute-force tracker. */
export const LOGIN_THROTTLE_PREFIX = 'auth:login';
