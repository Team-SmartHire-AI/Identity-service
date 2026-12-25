import { describe, expect, it, vi } from 'vitest';
import type { Database } from '../../src/db/index.js';
import { refreshTokens } from '../../src/db/schema/index.js';
import { DrizzleRefreshTokenRepository } from '../../src/repositories/implementations/drizzle-refresh-token.repository.js';

describe('DrizzleRefreshTokenRepository', () => {
  it('revokes current refresh token and creates replacement token in a single DB transaction', async () => {
    const now = new Date();
    const nextExpiresAt = new Date(now.getTime() + 604800 * 1000);
    const createdRecord = {
      id: 'rt-2',
      userId: 'user-1',
      tokenHash: 'next-hash',
      expiresAt: nextExpiresAt,
      revokedAt: null,
      replacedByTokenHash: null,
      createdAt: now,
      updatedAt: now,
    };

    const fakeTx = {
      update: vi.fn(() => ({
        set: () => ({
          where: () => ({
            returning: () => Promise.resolve([{ id: 'rt-1' }]),
          }),
        }),
      })),
      insert: vi.fn(() => ({
        values: () => ({
          returning: () => Promise.resolve([createdRecord]),
        }),
      })),
    };

    const fakeDb = {
      transaction: vi.fn(
        async (callback: (tx: typeof fakeTx) => Promise<typeof createdRecord | null>) =>
          callback(fakeTx),
      ),
    } as unknown as Database;

    const repo = new DrizzleRefreshTokenRepository(fakeDb);
    const result = await repo.rotateToken({
      userId: 'user-1',
      currentTokenHash: 'old-hash',
      nextTokenHash: 'next-hash',
      nextExpiresAt,
      now,
    });

    expect(result).toEqual(createdRecord);
    expect(fakeDb.transaction).toHaveBeenCalledTimes(1);
    expect(fakeTx.update).toHaveBeenCalledWith(refreshTokens);
    expect(fakeTx.insert).toHaveBeenCalledWith(refreshTokens);
  });

  it('returns null without inserting replacement token when current token is already revoked', async () => {
    const fakeTx = {
      update: vi.fn(() => ({
        set: () => ({
          where: () => ({
            returning: () => Promise.resolve([]),
          }),
        }),
      })),
      insert: vi.fn(),
    };

    const fakeDb = {
      transaction: vi.fn(async (callback: (tx: typeof fakeTx) => Promise<null>) =>
        callback(fakeTx),
      ),
    } as unknown as Database;

    const repo = new DrizzleRefreshTokenRepository(fakeDb);
    const result = await repo.rotateToken({
      userId: 'user-1',
      currentTokenHash: 'old-hash',
      nextTokenHash: 'next-hash',
      nextExpiresAt: new Date(Date.now() + 604800 * 1000),
      now: new Date(),
    });

    expect(result).toBeNull();
    expect(fakeDb.transaction).toHaveBeenCalledTimes(1);
    expect(fakeTx.update).toHaveBeenCalledWith(refreshTokens);
    expect(fakeTx.insert).not.toHaveBeenCalled();
  });
});
