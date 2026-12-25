import { describe, expect, it, vi } from 'vitest';
import type { Database } from '../../src/db/index.js';
import { passwordResetTokens, refreshTokens, users } from '../../src/db/schema/index.js';
import { DrizzlePasswordResetTokenRepository } from '../../src/repositories/implementations/drizzle-password-reset-token.repository.js';

describe('DrizzlePasswordResetTokenRepository', () => {
  it('consumes reset token, updates password, and revokes refresh tokens inside a single DB transaction', async () => {
    const updateTables: unknown[] = [];

    const fakeTx = {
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
      select: vi.fn(() => ({
        from: () => ({
          where: () => ({
            limit: () => Promise.resolve([{ id: 'user-1', status: 'ACTIVE' }]),
          }),
        }),
      })),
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
    expect(updateTables).toEqual([passwordResetTokens, users, refreshTokens]);
  });

  it('returns false without modifying user or refresh tokens when token is already consumed', async () => {
    const updateTables: unknown[] = [];

    const fakeTx = {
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
      select: vi.fn(),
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
    expect(updateTables).toEqual([passwordResetTokens]);
    expect(fakeTx.select).not.toHaveBeenCalled();
  });
});
