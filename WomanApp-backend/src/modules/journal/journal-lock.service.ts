import {
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import * as argon2 from 'argon2';
import { createHash, randomBytes } from 'node:crypto';
import { PrismaService } from '../../infra/prisma/prisma.service';
import {
  JournalUnlockResponseDto,
  SetJournalPinDto,
  VerifyJournalPinDto,
} from './dto/journal-lock.dto';

const LOCK_MAX_ATTEMPTS = 5;
const LOCKOUT_MINUTES = 15;
const SESSION_MINUTES = 15;

@Injectable()
export class JournalLockService {
  constructor(private readonly prisma: PrismaService) {}

  async setPin(userId: string, dto: SetJournalPinDto): Promise<void> {
    const pinHash = await argon2.hash(dto.pin, { type: argon2.argon2id });
    await this.prisma.journalLock.upsert({
      where: { userId },
      create: { userId, pinHash },
      update: { pinHash, failedAttempts: 0, lockedUntil: null },
    });
    await this.prisma.journalLockSession.deleteMany({ where: { userId } });
  }

  async verifyPin(
    userId: string,
    dto: VerifyJournalPinDto,
  ): Promise<JournalUnlockResponseDto> {
    const lock = await this.prisma.journalLock.findUnique({
      where: { userId },
    });
    if (!lock) {
      throw new ForbiddenException({
        code: 'JOURNAL_LOCK_NOT_SET',
        message: 'Set a Journal PIN before unlocking entries.',
      });
    }

    if (lock.lockedUntil && lock.lockedUntil > new Date()) {
      throw new HttpException(
        {
          code: 'JOURNAL_LOCKED',
          message: 'Too many incorrect PIN attempts. Try again later.',
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const valid = await argon2.verify(lock.pinHash, dto.pin);
    if (!valid) {
      const failedAttempts = lock.failedAttempts + 1;
      await this.prisma.journalLock.update({
        where: { userId },
        data: {
          failedAttempts,
          lockedUntil:
            failedAttempts >= LOCK_MAX_ATTEMPTS
              ? new Date(Date.now() + LOCKOUT_MINUTES * 60_000)
              : null,
        },
      });
      throw new UnauthorizedException({
        code: 'INVALID_JOURNAL_PIN',
        message: 'Journal PIN is incorrect.',
      });
    }

    const rawToken = randomBytes(32).toString('base64url');
    const expiresAt = new Date(Date.now() + SESSION_MINUTES * 60_000);
    await this.prisma.journalLock.update({
      where: { userId },
      data: { failedAttempts: 0, lockedUntil: null },
    });
    await this.prisma.journalLockSession.create({
      data: {
        userId,
        tokenHash: this.hashToken(rawToken),
        expiresAt,
      },
    });

    return { unlockToken: rawToken, expiresAt: expiresAt.toISOString() };
  }

  async assertUnlocked(userId: string, rawToken?: string): Promise<void> {
    if (!rawToken) {
      throw new UnauthorizedException({
        code: 'JOURNAL_UNLOCK_REQUIRED',
        message: 'A valid journal unlock token is required.',
      });
    }

    const session = await this.prisma.journalLockSession.findUnique({
      where: { tokenHash: this.hashToken(rawToken) },
    });
    if (
      !session ||
      session.userId !== userId ||
      session.expiresAt <= new Date()
    ) {
      throw new UnauthorizedException({
        code: 'JOURNAL_UNLOCK_REQUIRED',
        message: 'A valid journal unlock token is required.',
      });
    }
  }

  private hashToken(rawToken: string): string {
    return createHash('sha256').update(rawToken).digest('hex');
  }
}
