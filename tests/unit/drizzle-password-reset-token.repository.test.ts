import { describe, expect, it, vi } from 'vitest';
import type { Database } from '../../src/db/index.js';
import { passwordResetTokens, refreshTokens, users } from '../../src/db/schema/index.js';
import { DrizzlePasswordResetTokenRepository } from '../../src/repositories/implementations/drizzle-password-reset-token.repository.js';

describe('DrizzlePasswordResetTokenRepository', () => {
  it('locks user row, consumes reset token, updates password/tokenVersion, and revokes refresh tokens inside one DB transaction', async () => {
    const updateTables: unknown[] = [];
    const forMock = vi.fn(() => Promise.resolve([{ id: 'user-1', status: 'ACTIVE' }]));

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
      update: vi.fn((table: unknown) => {
        updateTables.push(table);
        return {
          set: () => ({
            where: () => ({
              returning: () => Promise.resolve([{ id: 'row-1' }]),
            }),
          }),
        };
      }),
    };

    const fakeDb = {
      transaction: vi.fn(async (callback: (tx: typeof fakeTx) => Promise<boolean>) =>
        callback(fakeTx),
      ),
    } as unknown as Database;

    const repo = new DrizzlePasswordResetTokenRepository(fakeDb);
    const result = await repo.consumeAndResetPassword({
      tokenId: 'token-1',
      userId: 'user-1',
      hashedPassword: 'hashed-password',
      now: new Date(),
    });

    expect(result).toBe(true);
    expect(fakeDb.transaction).toHaveBeenCalledTimes(1);
    expect(forMock).toHaveBeenCalledWith('update');
    expect(updateTables).toEqual([passwordResetTokens, users, refreshTokens]);
  });

  it('returns false without modifying user or refresh tokens when token is already consumed', async () => {
    const updateTables: unknown[] = [];
    const forMock = vi.fn(() => Promise.resolve([{ id: 'user-1', status: 'ACTIVE' }]));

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
      update: vi.fn((table: unknown) => {
        updateTables.push(table);
        return {
          set: () => ({
            where: () => ({
              returning: () => Promise.resolve([]),
            }),
          }),
        };
      }),
    };

    const fakeDb = {
      transaction: vi.fn(async (callback: (tx: typeof fakeTx) => Promise<boolean>) =>
        callback(fakeTx),
      ),
    } as unknown as Database;

    const repo = new DrizzlePasswordResetTokenRepository(fakeDb);
    const result = await repo.consumeAndResetPassword({
      tokenId: 'token-1',
      userId: 'user-1',
      hashedPassword: 'hashed-password',
      now: new Date(),
    });

    expect(result).toBe(false);
    expect(fakeDb.transaction).toHaveBeenCalledTimes(1);
    expect(forMock).toHaveBeenCalledWith('update');
    expect(updateTables).toEqual([passwordResetTokens]);
  });
});
