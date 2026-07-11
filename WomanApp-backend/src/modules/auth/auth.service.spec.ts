import { UnauthorizedException } from '@nestjs/common';
import { AuthService } from './auth.service';
import type { RequestContext } from './auth.utils';

/**
 * Focused unit tests for the refresh-token rotation/reuse-detection logic —
 * the correctness-critical part of Phase 3's acceptance criteria. Every
 * dependency is a hand-rolled mock; this deliberately avoids bootstrapping a
 * full Nest DI container since the class under test is pure logic wired
 * through injected collaborators.
 */
describe('AuthService — refresh token rotation & reuse detection', () => {
  const context: RequestContext = { ip: '127.0.0.1', userAgent: 'jest' };

  const REFRESH_TTL_MS = 30 * 24 * 60 * 60 * 1000;

  function buildService(overrides: {
    existingRecord?: Record<string, unknown> | null;
    user?: Record<string, unknown> | null;
    claimedCount?: number;
  }) {
    const record = overrides.existingRecord;

    const txRefreshToken = {
      updateMany: jest.fn().mockResolvedValue({
        count: overrides.claimedCount ?? 1,
      }),
      create: jest.fn().mockResolvedValue(undefined),
    };
    const tx = { refreshToken: txRefreshToken };

    const prisma = {
      refreshToken: {
        findUnique: jest.fn().mockResolvedValue(record ?? null),
      },
      user: {
        findUnique: jest.fn().mockResolvedValue(
          overrides.user ?? {
            id: 'user-1',
            email: 'jane@example.com',
            status: 'active',
          },
        ),
      },
      userRole: {
        findMany: jest.fn().mockResolvedValue([{ role: { name: 'user' } }]),
      },
      $transaction: jest.fn((cb: (tx: unknown) => unknown) => cb(tx)),
    };

    const tokens = {
      hashOpaqueToken: jest.fn((raw: string) => `hash(${raw})`),
      generateOpaqueToken: jest.fn(() => 'brand-new-raw-token'),
      refreshTtlMs: jest.fn(() => REFRESH_TTL_MS),
      accessTtlMs: jest.fn(() => 15 * 60 * 1000),
      signAccessToken: jest.fn(() => 'signed.access.token'),
    };

    const config = { getOrThrow: jest.fn() };
    const googleAuth = {};
    const loginThrottle = {
      assertNotLocked: jest.fn(),
      recordFailure: jest.fn(),
      recordSuccess: jest.fn(),
    };
    const audit = { record: jest.fn().mockResolvedValue(undefined) };
    const mailer = { sendPasswordResetEmail: jest.fn() };

    const service = new AuthService(
      prisma as never,
      tokens as never,
      config as never,
      googleAuth as never,
      loginThrottle as never,
      audit as never,
      mailer as never,
    );

    return { service, prisma, tokens, txRefreshToken };
  }

  it('rotates a valid, unused refresh token: revokes the old one and issues a new pair', async () => {
    const now = Date.now();
    const { service, tokens, txRefreshToken } = buildService({
      existingRecord: {
        id: 'token-1',
        userId: 'user-1',
        familyId: 'family-1',
        tokenHash: 'hash(raw-token)',
        revokedAt: null,
        expiresAt: new Date(now + REFRESH_TTL_MS),
      },
      claimedCount: 1,
    });

    const result = await service.refresh(
      { refreshToken: 'raw-token' },
      context,
    );

    // The old token was claimed for revocation (WHERE id + revokedAt: null)...
    expect(txRefreshToken.updateMany).toHaveBeenNthCalledWith(1, {
      where: { id: 'token-1', revokedAt: null },
      data: { revokedAt: expect.any(Date) },
    });
    // ...and exactly one new token row was created, chained via rotatedFromId.
    expect(txRefreshToken.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        userId: 'user-1',
        familyId: 'family-1',
        rotatedFromId: 'token-1',
        tokenHash: 'hash(brand-new-raw-token)',
      }),
    });
    expect(result.refreshToken).toBe('brand-new-raw-token');
    expect(result.accessToken).toBe('signed.access.token');
    expect(tokens.signAccessToken).toHaveBeenCalledWith({
      sub: 'user-1',
      email: 'jane@example.com',
      roles: ['user'],
    });
  });

  it('detects reuse of an already-rotated token and revokes the whole family', async () => {
    const now = Date.now();
    const { service, txRefreshToken } = buildService({
      existingRecord: {
        id: 'token-1',
        userId: 'user-1',
        familyId: 'family-1',
        tokenHash: 'hash(raw-token)',
        // Already revoked — this simulates presenting a token a second time
        // after it was rotated away.
        revokedAt: new Date(now - 1000),
        expiresAt: new Date(now + REFRESH_TTL_MS),
      },
      // The guarded updateMany (WHERE revokedAt: null) matches 0 rows since
      // it's already revoked — this is what the atomic race-safe check relies on.
      claimedCount: 0,
    });

    await expect(
      service.refresh({ refreshToken: 'raw-token' }, context),
    ).rejects.toMatchObject({
      response: expect.objectContaining({ code: 'REFRESH_TOKEN_REUSED' }),
    });

    expect(txRefreshToken.updateMany).toHaveBeenNthCalledWith(1, {
      where: { id: 'token-1', revokedAt: null },
      data: { revokedAt: expect.any(Date) },
    });
    // Second call revokes every still-active token in the family.
    expect(txRefreshToken.updateMany).toHaveBeenNthCalledWith(2, {
      where: { familyId: 'family-1', revokedAt: null },
      data: { revokedAt: expect.any(Date) },
    });
    // No replacement token is ever issued on the reuse path.
    expect(txRefreshToken.create).not.toHaveBeenCalled();
  });

  it('treats a concurrent double-refresh race the same as reuse (no duplicate rotation)', async () => {
    const now = Date.now();
    // Simulates: the row is still unrevoked when read, but a concurrent
    // request wins the atomic claim first — this request's guarded
    // updateMany matches 0 rows even though revokedAt looked null at read time.
    const { service, txRefreshToken } = buildService({
      existingRecord: {
        id: 'token-1',
        userId: 'user-1',
        familyId: 'family-1',
        tokenHash: 'hash(raw-token)',
        revokedAt: null,
        expiresAt: new Date(now + REFRESH_TTL_MS),
      },
      claimedCount: 0,
    });

    await expect(
      service.refresh({ refreshToken: 'raw-token' }, context),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(txRefreshToken.create).not.toHaveBeenCalled();
  });

  it('rejects an expired refresh token without touching the family', async () => {
    const now = Date.now();
    const { service, prisma } = buildService({
      existingRecord: {
        id: 'token-1',
        userId: 'user-1',
        familyId: 'family-1',
        tokenHash: 'hash(raw-token)',
        revokedAt: null,
        expiresAt: new Date(now - 1000),
      },
    });

    await expect(
      service.refresh({ refreshToken: 'raw-token' }, context),
    ).rejects.toMatchObject({
      response: expect.objectContaining({ code: 'REFRESH_TOKEN_EXPIRED' }),
    });
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('rejects an unknown refresh token', async () => {
    const { service } = buildService({ existingRecord: null });

    await expect(
      service.refresh({ refreshToken: 'never-issued' }, context),
    ).rejects.toMatchObject({
      response: expect.objectContaining({ code: 'INVALID_REFRESH_TOKEN' }),
    });
  });

  it('rejects refresh for a no-longer-active account', async () => {
    const now = Date.now();
    const { service } = buildService({
      existingRecord: {
        id: 'token-1',
        userId: 'user-1',
        familyId: 'family-1',
        tokenHash: 'hash(raw-token)',
        revokedAt: null,
        expiresAt: new Date(now + REFRESH_TTL_MS),
      },
      user: {
        id: 'user-1',
        email: 'jane@example.com',
        status: 'pending_deletion',
      },
      claimedCount: 1,
    });

    await expect(
      service.refresh({ refreshToken: 'raw-token' }, context),
    ).rejects.toMatchObject({
      response: expect.objectContaining({ code: 'UNAUTHORIZED' }),
    });
  });
});
