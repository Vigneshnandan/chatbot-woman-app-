import { Injectable, Logger } from '@nestjs/common';
import type { AuditAction, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

export interface RecordAuditEventParams {
  userId: string;
  action: AuditAction;
  ipAddress?: string;
  userAgent?: string;
  metadata?: Prisma.InputJsonValue;
}

/**
 * Shared audit trail for security-sensitive account events (login, logout,
 * password change, deletion, export — Phase 3). Writing an audit entry is
 * never allowed to break the request it's attached to: failures are logged
 * and swallowed, matching the "core logging must work even if [a non-critical
 * concern] is down" graceful-degradation principle.
 */
@Injectable()
export class AuditLogService {
  private readonly logger = new Logger(AuditLogService.name);

  constructor(private readonly prisma: PrismaService) {}

  async record(params: RecordAuditEventParams): Promise<void> {
    try {
      await this.prisma.auditLog.create({
        data: {
          userId: params.userId,
          action: params.action,
          ipAddress: params.ipAddress,
          userAgent: params.userAgent,
          metadata: params.metadata,
        },
      });
    } catch (err) {
      this.logger.error(
        `Failed to record audit event "${params.action}" for user ${params.userId}: ${(err as Error).message}`,
      );
    }
  }
}
