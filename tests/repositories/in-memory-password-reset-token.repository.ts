import { randomUUID } from 'node:crypto';
import type {
  CreatePasswordResetTokenInput,
  PasswordResetTokenRecord,
} from '../../src/models/password-reset-token.model.js';
import type { IPasswordResetTokenRepository } from '../../src/repositories/interfaces/password-reset-token.repository.interface.js';
import { BaseInMemoryRepository } from './base-in-memory.repository.js';

export class InMemoryPasswordResetTokenRepository
  extends BaseInMemoryRepository<PasswordResetTokenRecord, string>
  implements IPasswordResetTokenRepository
{
  constructor(initialData: readonly PasswordResetTokenRecord[] = []) {
    super(initialData);
  }

  protected override clone(item: PasswordResetTokenRecord): PasswordResetTokenRecord {
    return {
      ...item,
      expiresAt: new Date(item.expiresAt),
      consumedAt: item.consumedAt ? new Date(item.consumedAt) : null,
      createdAt: new Date(item.createdAt),
      updatedAt: new Date(item.updatedAt),
    };
  }

  public async findLatestByUserId(userId: string): Promise<PasswordResetTokenRecord | null> {
    const allTokens = await this.findAll();
    let latest: PasswordResetTokenRecord | null = null;
    for (const record of allTokens) {
      if (record.userId !== userId) {
        continue;
      }
      if (!latest || record.createdAt.getTime() >= latest.createdAt.getTime()) {
        latest = record;
      }
    }
    return latest;
  }

  public async findActiveByTokenHash(
    tokenHash: string,
    referenceDate: Date,
  ): Promise<PasswordResetTokenRecord | null> {
    const allTokens = await this.findAll();
    return (
      allTokens.find(
        (record) =>
          record.tokenHash === tokenHash &&
          record.consumedAt === null &&
          record.expiresAt.getTime() > referenceDate.getTime(),
      ) ?? null
    );
  }

  public async replaceUserToken(
    input: CreatePasswordResetTokenInput,
  ): Promise<PasswordResetTokenRecord> {
    const now = new Date();
    const allTokens = await this.findAll();
    for (const record of allTokens) {
      if (record.userId === input.userId && record.consumedAt === null) {
        await this.update(record.id, { consumedAt: now, updatedAt: now });
      }
    }

    const tokenRecord: PasswordResetTokenRecord = {
      id: randomUUID(),
      userId: input.userId,
      tokenHash: input.tokenHash,
      expiresAt: new Date(input.expiresAt),
      consumedAt: null,
      createdAt: now,
      updatedAt: now,
    };

    return this.create(tokenRecord);
  }

  public async consumeTokenIfValid(tokenId: string, consumedAt: Date): Promise<boolean> {
    const existing = await this.findById(tokenId);
    if (
      !existing ||
      existing.consumedAt !== null ||
      existing.expiresAt.getTime() <= consumedAt.getTime()
    ) {
      return false;
    }

    const updated = await this.update(tokenId, {
      consumedAt: new Date(consumedAt),
      updatedAt: new Date(),
    });
    return updated !== null;
  }

  public async deleteExpired(referenceDate: Date): Promise<number> {
    const allTokens = await this.findAll();
    let deletedCount = 0;
    for (const record of allTokens) {
      if (record.expiresAt.getTime() <= referenceDate.getTime()) {
        const deleted = await this.delete(record.id);
        if (deleted) {
          deletedCount += 1;
        }
      }
    }
    return deletedCount;
  }
}
