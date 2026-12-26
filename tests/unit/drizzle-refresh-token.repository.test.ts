import { describe, expect, it, vi } from 'vitest';
import type { Database } from '../../src/db/index.js';
import { refreshTokens } from '../../src/db/schema/index.js';
import { DrizzleRefreshTokenRepository } from '../../src/repositories/implementations/drizzle-refresh-token.repository.js';

describe('DrizzleRefreshTokenRepository', () => {
  it('locks user row, checks tokenVersion, revokes current token, and creates replacement token in one DB transaction', async () => {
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

    const forMock = vi.fn(() =>
      Promise.resolve([{ id: 'user-1', status: 'ACTIVE', tokenVersion: 1 }]),
    );
    const fakeTx = {
      select: vi.fn(() => ({
        from: () => ({
          where: () => ({
            limit: () => ({
              for: forMock,
            }),
          }),
        }),
      })),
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
      expectedTokenVersion: 1,
      currentTokenHash: 'old-hash',
      nextTokenHash: 'next-hash',
      nextExpiresAt,
      now,
    });

    expect(result).toEqual(createdRecord);
    expect(fakeDb.transaction).toHaveBeenCalledTimes(1);
    expect(forMock).toHaveBeenCalledWith('update');
    expect(fakeTx.update).toHaveBeenCalledWith(refreshTokens);
    expect(fakeTx.insert).toHaveBeenCalledWith(refreshTokens);
  });

  it('returns null without inserting replacement token when tokenVersion changed concurrently', async () => {
    const forMock = vi.fn(() =>
      Promise.resolve([{ id: 'user-1', status: 'ACTIVE', tokenVersion: 2 }]),
    );
    const fakeTx = {
      select: vi.fn(() => ({
        from: () => ({
          where: () => ({
            limit: () => ({
              for: forMock,
            }),
          }),
        }),
      })),
      update: vi.fn(),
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
      expectedTokenVersion: 1,
      currentTokenHash: 'old-hash',
      nextTokenHash: 'next-hash',
      nextExpiresAt: new Date(Date.now() + 604800 * 1000),
      now: new Date(),
    });

    expect(result).toBeNull();
    expect(fakeDb.transaction).toHaveBeenCalledTimes(1);
    expect(forMock).toHaveBeenCalledWith('update');
    expect(fakeTx.update).not.toHaveBeenCalled();
    expect(fakeTx.insert).not.toHaveBeenCalled();
  });

  it('aborts createLoginSession when locked user password or tokenVersion changed concurrently', async () => {
    const forMock = vi.fn(() =>
      Promise.resolve([
        { id: 'user-1', password: 'new-password-hash', status: 'ACTIVE', tokenVersion: 2 },
      ]),
    );
    const fakeTx = {
      select: vi.fn(() => ({
        from: () => ({
          where: () => ({
            limit: () => ({
              for: forMock,
            }),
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
    const result = await repo.createLoginSession({
      userId: 'user-1',
      expectedPasswordHash: 'old-password-hash',
      expectedTokenVersion: 1,
      tokenHash: 'session-hash',
      expiresAt: new Date(Date.now() + 604800 * 1000),
      now: new Date(),
    });

    expect(result).toBeNull();
    expect(forMock).toHaveBeenCalledWith('update');
    expect(fakeTx.insert).not.toHaveBeenCalled();
  });
});
