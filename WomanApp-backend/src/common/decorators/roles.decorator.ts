import { SetMetadata } from '@nestjs/common';

export const ROLES_KEY = 'roles';

/**
 * Restricts a route to users holding at least one of the given roles (checked
 * against the roles embedded in the access token at login). Routes without
 * `@Roles()` are reachable by any authenticated user — the single "user" role
 * is implicit for MVP, but the mechanism supports adding roles later without
 * touching the guard.
 */
export const Roles = (...roles: string[]) => SetMetadata(ROLES_KEY, roles);
