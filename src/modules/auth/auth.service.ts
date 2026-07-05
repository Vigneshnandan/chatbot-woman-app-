import {
  ConflictException,
  Inject,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as argon2 from 'argon2';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../../infra/prisma/prisma.service';
import { AuditLogService } from '../../infra/audit/audit-log.service';
import { DEFAULT_ROLE, MAILER } from './auth.constants';
import { AuthResponseDto } from './dto/auth-response.dto';
import { ForgotPasswordDto } from './dto/forgot-password.dto';
import { GoogleLoginDto } from './dto/google-login.dto';
import { LoginDto } from './dto/login.dto';
import { RefreshDto } from './dto/refresh.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';
import { SignupDto } from './dto/signup.dto';
import { GoogleAuthService } from './google-auth.service';
import { LoginThrottleService } from './login-throttle.service';
import type { Mailer } from './mailer/mailer.interface';
import { TokenService } from './token.service';
import {
  buildDeviceInfo,
  normalizeEmail,
  type RequestContext,
} from './auth.utils';
import type { AuthenticatedUser } from '../../common/interfaces/authenticated-request.interface';

/**
 * Lazily-computed, module-scoped argon2id hash of a fixed dummy value.
 *
 * Verifying against this when a login's email doesn't match any account keeps
 * the failure path's timing indistinguishable from a wrong-password failure
 * on a real account — otherwise "no such user" would return near-instantly
 * while "wrong password" pays the full argon2 cost, letting an attacker
 * enumerate registered emails purely by response time.
 */
let dummyHashPromise: Promise<string> | null = null;
function getDummyHash(): Promise<string> {
  dummyHashPromise ??= argon2.hash(
    'dummy-password-for-constant-time-login-checks',
    { type: argon2.argon2id },
  );
  return dummyHashPromise;
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tokens: TokenService,
    private readonly config: ConfigService,
    private readonly googleAuth: GoogleAuthService,
    private readonly loginThrottle: LoginThrottleService,
    private readonly audit: AuditLogService,
    @Inject(MAILER) private readonly mailer: Mailer,
  ) {}

  async signup(
    dto: SignupDto,
    context: RequestContext,
  ): Promise<AuthResponseDto> {
    const email = normalizeEmail(dto.email);

    const existing = await this.prisma.user.findUnique({ where: { email } });
    if (existing) {
      throw new ConflictException({
        code: 'EMAIL_ALREADY_REGISTERED',
        message: 'An account with this email already exists.',
      });
    }

    const passwordHash = await argon2.hash(dto.password, {
      type: argon2.argon2id,
    });

    const user = await this.prisma.$transaction(async (tx) => {
      const created = await tx.user.create({ data: { email, passwordHash } });
      await tx.userProfile.create({
        data: {
          userId: created.id,
          displayName: dto.displayName,
          timezone: dto.timezone ?? 'UTC',
        },
      });
      // Depends on Phase 2's seed script having run (seeds the "user" role).
      const role = await tx.role.findUniqueOrThrow({
        where: { name: DEFAULT_ROLE },
      });
      await tx.userRole.create({
        data: { userId: created.id, roleId: role.id },
      });
      return created;
    });

    await this.audit.record({
      userId: user.id,
      action: 'signup',
      ipAddress: context.ip,
      userAgent: context.userAgent,
    });

    return this.issueTokensForNewSession(
      user.id,
      user.email,
      [DEFAULT_ROLE],
      context,
    );
  }

  async login(
    dto: LoginDto,
    context: RequestContext,
  ): Promise<AuthResponseDto> {
    const email = normalizeEmail(dto.email);
    await this.loginThrottle.assertNotLocked(email, context.ip);

    const user = await this.prisma.user.findUnique({ where: { email } });
    const hashToCheck = user?.passwordHash ?? (await getDummyHash());
    const passwordMatches = await argon2.verify(hashToCheck, dto.password);
    const loginOk =
      passwordMatches && !!user?.passwordHash && user.status === 'active';

    if (!loginOk) {
      await this.loginThrottle.recordFailure(email, context.ip);
      if (user) {
        await this.audit.record({
          userId: user.id,
          action: 'login_failed',
          ipAddress: context.ip,
          userAgent: context.userAgent,
        });
      }
      throw new UnauthorizedException({
        code: 'INVALID_CREDENTIALS',
        message: 'Invalid email or password.',
      });
    }

    await this.loginThrottle.recordSuccess(email);
    const roles = await this.getRoleNames(user!.id);
    await this.audit.record({
      userId: user!.id,
      action: 'login',
      ipAddress: context.ip,
      userAgent: context.userAgent,
    });
    return this.issueTokensForNewSession(user!.id, user!.email, roles, context);
  }

  async loginWithGoogle(
    dto: GoogleLoginDto,
    context: RequestContext,
  ): Promise<AuthResponseDto> {
    const profile = await this.googleAuth.verifyIdToken(dto.idToken);
    const email = normalizeEmail(profile.email);

    let user = await this.prisma.user.findFirst({
      where: { OR: [{ googleId: profile.googleId }, { email }] },
    });
    let linked = false;

    if (!user) {
      user = await this.prisma.$transaction(async (tx) => {
        const created = await tx.user.create({
          data: { email, googleId: profile.googleId },
        });
        await tx.userProfile.create({
          data: { userId: created.id, timezone: 'UTC' },
        });
        const role = await tx.role.findUniqueOrThrow({
          where: { name: DEFAULT_ROLE },
        });
        await tx.userRole.create({
          data: { userId: created.id, roleId: role.id },
        });
        return created;
      });
    } else if (!user.googleId) {
      user = await this.prisma.user.update({
        where: { id: user.id },
        data: { googleId: profile.googleId },
      });
      linked = true;
    } else if (user.googleId !== profile.googleId) {
      throw new ConflictException({
        code: 'GOOGLE_ACCOUNT_MISMATCH',
        message: 'This email is already linked to a different Google account.',
      });
    }

    if (user.status !== 'active') {
      throw new UnauthorizedException({
        code: 'UNAUTHORIZED',
        message: 'Account is not active.',
      });
    }

    if (linked) {
      await this.audit.record({
        userId: user.id,
        action: 'google_account_linked',
        ipAddress: context.ip,
        userAgent: context.userAgent,
      });
    }

    const roles = await this.getRoleNames(user.id);
    await this.audit.record({
      userId: user.id,
      action: 'login',
      ipAddress: context.ip,
      userAgent: context.userAgent,
      metadata: { method: 'google' },
    });
    return this.issueTokensForNewSession(user.id, user.email, roles, context);
  }

  async refresh(
    dto: RefreshDto,
    context: RequestContext,
  ): Promise<AuthResponseDto> {
    const tokenHash = this.tokens.hashOpaqueToken(dto.refreshToken);
    const record = await this.prisma.refreshToken.findUnique({
      where: { tokenHash },
    });
    if (!record) {
      throw new UnauthorizedException({
        code: 'INVALID_REFRESH_TOKEN',
        message: 'Refresh token is invalid.',
      });
    }
    if (record.expiresAt.getTime() < Date.now()) {
      throw new UnauthorizedException({
        code: 'REFRESH_TOKEN_EXPIRED',
        message: 'Refresh token has expired.',
      });
    }

    // Atomically claim this token for rotation. The WHERE-guarded update is
    // what makes reuse detection race-safe: if two requests present the same
    // valid token concurrently, only one can flip revokedAt null -> now; the
    // loser's count is 0 and is treated as reuse, exactly like a genuinely
    // replayed token would be.
    const rotation = await this.prisma.$transaction(async (tx) => {
      const claimed = await tx.refreshToken.updateMany({
        where: { id: record.id, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      if (claimed.count === 0) {
        await tx.refreshToken.updateMany({
          where: { familyId: record.familyId, revokedAt: null },
          data: { revokedAt: new Date() },
        });
        return { reused: true as const };
      }

      const rawToken = this.tokens.generateOpaqueToken();
      await tx.refreshToken.create({
        data: {
          userId: record.userId,
          tokenHash: this.tokens.hashOpaqueToken(rawToken),
          familyId: record.familyId,
          rotatedFromId: record.id,
          expiresAt: new Date(Date.now() + this.tokens.refreshTtlMs()),
          deviceInfo: buildDeviceInfo(context),
        },
      });
      return { reused: false as const, rawToken };
    });

    if (rotation.reused) {
      throw new UnauthorizedException({
        code: 'REFRESH_TOKEN_REUSED',
        message:
          'This refresh token was already used. All sessions in this chain have been revoked as a precaution.',
      });
    }

    const user = await this.prisma.user.findUnique({
      where: { id: record.userId },
    });
    if (!user || user.status !== 'active') {
      throw new UnauthorizedException({
        code: 'UNAUTHORIZED',
        message: 'Account is not active.',
      });
    }

    const roles = await this.getRoleNames(user.id);
    const accessToken = this.tokens.signAccessToken({
      sub: user.id,
      email: user.email,
      roles,
    });
    return this.toAuthResponse(accessToken, rotation.rawToken);
  }

  async logout(
    dto: RefreshDto,
    currentUser: AuthenticatedUser,
    context: RequestContext,
  ): Promise<void> {
    const tokenHash = this.tokens.hashOpaqueToken(dto.refreshToken);
    // Scoped to the caller's own userId — a valid access token can only ever
    // revoke that same user's own refresh tokens (ownership check).
    await this.prisma.refreshToken.updateMany({
      where: { tokenHash, userId: currentUser.id, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    await this.audit.record({
      userId: currentUser.id,
      action: 'logout',
      ipAddress: context.ip,
      userAgent: context.userAgent,
    });
  }

  async logoutAll(
    currentUser: AuthenticatedUser,
    context: RequestContext,
  ): Promise<void> {
    await this.prisma.refreshToken.updateMany({
      where: { userId: currentUser.id, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    await this.audit.record({
      userId: currentUser.id,
      action: 'logout_all',
      ipAddress: context.ip,
      userAgent: context.userAgent,
    });
  }

  async forgotPassword(
    dto: ForgotPasswordDto,
    context: RequestContext,
  ): Promise<void> {
    const email = normalizeEmail(dto.email);
    const user = await this.prisma.user.findUnique({ where: { email } });

    // Always respond identically regardless of whether the account exists (or
    // is Google-only, with no password to reset) — prevents email enumeration.
    if (user?.passwordHash && user.status === 'active') {
      const { ttlMinutes, urlBase } = this.config.getOrThrow<{
        ttlMinutes: number;
        urlBase: string;
      }>('auth.passwordReset');

      const rawToken = this.tokens.generateOpaqueToken();
      await this.prisma.passwordResetToken.create({
        data: {
          userId: user.id,
          tokenHash: this.tokens.hashOpaqueToken(rawToken),
          expiresAt: new Date(Date.now() + ttlMinutes * 60_000),
        },
      });

      const resetUrl = `${urlBase}?token=${encodeURIComponent(rawToken)}`;
      await this.mailer.sendPasswordResetEmail({
        to: user.email,
        resetUrl,
        ttlMinutes,
      });
      await this.audit.record({
        userId: user.id,
        action: 'password_reset_requested',
        ipAddress: context.ip,
        userAgent: context.userAgent,
      });
    }
  }

  async resetPassword(
    dto: ResetPasswordDto,
    context: RequestContext,
  ): Promise<void> {
    const tokenHash = this.tokens.hashOpaqueToken(dto.token);
    const record = await this.prisma.passwordResetToken.findUnique({
      where: { tokenHash },
    });

    if (!record || record.usedAt || record.expiresAt.getTime() < Date.now()) {
      throw new UnauthorizedException({
        code: 'INVALID_RESET_TOKEN',
        message: 'This password reset link is invalid or has expired.',
      });
    }

    const passwordHash = await argon2.hash(dto.newPassword, {
      type: argon2.argon2id,
    });

    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: record.userId },
        data: { passwordHash },
      }),
      this.prisma.passwordResetToken.update({
        where: { id: record.id },
        data: { usedAt: new Date() },
      }),
      // Resetting the password revokes every existing session — standard
      // practice in case the reset was needed due to a compromised account.
      this.prisma.refreshToken.updateMany({
        where: { userId: record.userId, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
    ]);

    await this.audit.record({
      userId: record.userId,
      action: 'password_reset_completed',
      ipAddress: context.ip,
      userAgent: context.userAgent,
    });
  }

  private async getRoleNames(userId: string): Promise<string[]> {
    const userRoles = await this.prisma.userRole.findMany({
      where: { userId },
      include: { role: true },
    });
    return userRoles.map((ur) => ur.role.name);
  }

  private async issueTokensForNewSession(
    userId: string,
    email: string,
    roles: string[],
    context: RequestContext,
  ): Promise<AuthResponseDto> {
    const rawToken = this.tokens.generateOpaqueToken();
    await this.prisma.refreshToken.create({
      data: {
        userId,
        tokenHash: this.tokens.hashOpaqueToken(rawToken),
        familyId: randomUUID(),
        expiresAt: new Date(Date.now() + this.tokens.refreshTtlMs()),
        deviceInfo: buildDeviceInfo(context),
      },
    });
    const accessToken = this.tokens.signAccessToken({
      sub: userId,
      email,
      roles,
    });
    return this.toAuthResponse(accessToken, rawToken);
  }

  private toAuthResponse(
    accessToken: string,
    refreshToken: string,
  ): AuthResponseDto {
    return {
      accessToken,
      refreshToken,
      tokenType: 'Bearer',
      expiresIn: Math.floor(this.tokens.accessTtlMs() / 1000),
    };
  }
}
