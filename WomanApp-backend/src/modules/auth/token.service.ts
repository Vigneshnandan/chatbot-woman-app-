import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { createHash, randomBytes } from 'node:crypto';

export interface AccessTokenPayload {
  sub: string;
  email: string;
  roles: string[];
}

/**
 * Token minting/verification for every credential type Auth issues:
 *
 * - **Access tokens** are short-lived signed JWTs (roles embedded, so RBAC
 *   checks don't need a DB round trip on every request).
 * - **Opaque tokens** (refresh tokens, password-reset tokens) are high-entropy
 *   random strings — NOT JWTs. Their owning table (`refresh_tokens.token_hash`
 *   / `password_reset_tokens.token_hash`) is the sole source of truth for
 *   validity/rotation/revocation/single-use, so signing a JWT would just be
 *   redundant ceremony; a plain random secret, hashed for storage, is the
 *   right primitive whenever validity is always checked against the DB anyway.
 */
@Injectable()
export class TokenService {
  constructor(
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
  ) {}

  signAccessToken(payload: AccessTokenPayload): string {
    return this.jwt.sign(payload, {
      secret: this.config.getOrThrow<string>('jwt.accessSecret'),
      expiresIn: this.config.getOrThrow<string>('jwt.accessTtl'),
    });
  }

  /** Throws JsonWebTokenError/TokenExpiredError on an invalid/expired token. */
  verifyAccessToken(token: string): AccessTokenPayload {
    return this.jwt.verify<AccessTokenPayload>(token, {
      secret: this.config.getOrThrow<string>('jwt.accessSecret'),
    });
  }

  /** A fresh opaque secret for a refresh token or password-reset token. */
  generateOpaqueToken(): string {
    return randomBytes(48).toString('base64url');
  }

  /** SHA-256 hex digest — fast lookup key; the token's own entropy is the security boundary. */
  hashOpaqueToken(rawToken: string): string {
    return createHash('sha256').update(rawToken).digest('hex');
  }

  accessTtlMs(): number {
    return parseDurationToMs(this.config.getOrThrow<string>('jwt.accessTtl'));
  }

  refreshTtlMs(): number {
    return parseDurationToMs(this.config.getOrThrow<string>('jwt.refreshTtl'));
  }
}

/** Parses simple "15m" / "30d" / "3600s" style durations (as used by JWT ttl config) into milliseconds. */
function parseDurationToMs(duration: string): number {
  const match = /^(\d+)(ms|s|m|h|d)$/.exec(duration.trim());
  if (!match) {
    throw new Error(`Unsupported duration format: "${duration}"`);
  }
  const value = Number(match[1]);
  const unitMs: Record<string, number> = {
    ms: 1,
    s: 1_000,
    m: 60_000,
    h: 3_600_000,
    d: 86_400_000,
  };
  return value * unitMs[match[2]];
}
