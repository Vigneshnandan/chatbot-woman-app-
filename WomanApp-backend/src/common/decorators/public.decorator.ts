import { SetMetadata } from '@nestjs/common';

export const IS_PUBLIC_KEY = 'isPublic';

/**
 * Opts a route out of the global JwtAuthGuard.
 *
 * All routes are authenticated by default (Phase 3 RBAC requirement /
 * Phase 10's "authenticated by default" audit item) — this is the explicit,
 * intentional exception for signup/login/refresh/health-check-style endpoints.
 */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);
