import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../infra/prisma/prisma.service';
import type { DataExporter } from './data-exporter.interface';

/**
 * Exports the account/auth-owned tables. Deliberately excludes true secrets
 * (`password_hash`, `token_hash`) even though they're hashed — they're never
 * useful to the user and only add attack surface if the export is
 * intercepted or stored insecurely by the client.
 */
@Injectable()
export class AccountDataExporter implements DataExporter {
  readonly key = 'account';

  constructor(private readonly prisma: PrismaService) {}

  async exportForUser(userId: string): Promise<unknown> {
    const [user, profile, userRoles, sessions, auditLogs, streaks] =
      await Promise.all([
        this.prisma.user.findUnique({
          where: { id: userId },
          select: {
            id: true,
            email: true,
            status: true,
            googleId: true,
            createdAt: true,
            updatedAt: true,
          },
        }),
        this.prisma.userProfile.findUnique({ where: { userId } }),
        this.prisma.userRole.findMany({
          where: { userId },
          include: { role: true },
        }),
        this.prisma.refreshToken.findMany({
          where: { userId },
          select: {
            id: true,
            familyId: true,
            deviceInfo: true,
            expiresAt: true,
            revokedAt: true,
            createdAt: true,
          },
        }),
        this.prisma.auditLog.findMany({
          where: { userId },
          orderBy: { createdAt: 'desc' },
        }),
        // Gamification state (Phase 6) spans multiple modules (water streaks,
        // routine streaks, ...) generically by a free-form `module` key, so
        // it's exported here rather than duplicated per owning module.
        this.prisma.userStreak.findMany({ where: { userId } }),
      ]);

    return {
      user,
      profile,
      roles: userRoles.map((userRole) => userRole.role.name),
      sessions,
      auditLogs,
      streaks,
    };
  }
}
