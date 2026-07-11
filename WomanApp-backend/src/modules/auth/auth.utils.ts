import type { Request } from 'express';
import type { Prisma } from '@prisma/client';

/** Trims and lowercases an email for consistent lookups/comparisons/Redis keys (mirrors citext at the DB layer). */
export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export interface RequestContext {
  ip: string;
  userAgent?: string;
}

/** Extracts the client IP/user-agent from an Express request for audit logging and device-info capture. */
export function extractRequestContext(req: Request): RequestContext {
  return {
    ip: req.ip ?? req.socket.remoteAddress ?? 'unknown',
    userAgent: req.headers['user-agent'],
  };
}

export function buildDeviceInfo(
  context: RequestContext,
): Prisma.InputJsonValue {
  return { ip: context.ip, userAgent: context.userAgent ?? null };
}
