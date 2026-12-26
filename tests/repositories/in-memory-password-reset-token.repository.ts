import { randomUUID } from 'node:crypto';
import type {
  CreatePasswordResetTokenInput,
  PasswordResetTokenRecord,
} from '../../src/models/password-reset-token.model.js';
import type {
  ConsumeAndResetPasswordInput,
  IPasswordResetTokenRepository,
} from '../../src/repositories/interfaces/password-reset-token.repository.interface.js';
import type { IRefreshTokenRepository } from '../../src/repositories/interfaces/refresh-token.repository.interface.js';
import { BaseInMemoryRepository } from './base-in-memory.repository.js';
import type { InMemoryUserRepository } from './in-memory-user.repository.js';

export class InMemoryPasswordResetTokenRepository
  extends BaseInMemoryRepository<PasswordResetTokenRecord, string>
  implements IPasswordResetTokenRepository
{
  private readonly userRepository?: InMemoryUserRepository;
  private readonly refreshTokenRepository?: IRefreshTokenRepository;

  constructor(
    userRepositoryOrInitialData?: InMemoryUserRepository | readonly PasswordResetTokenRecord[],
    refreshTokenRepository?: IRefreshTokenRepository,
  ) {
    super(Array.isArray(userRepositoryOrInitialData) ? userRepositoryOrInitialData : []);
    if (userRepositoryOrInitialData && !Array.isArray(userRepositoryOrInitialData)) {
      this.userRepository = userRepositoryOrInitialData as InMemoryUserRepository;
    }
    this.refreshTokenRepository = refreshTokenRepository;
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
    const existing = this.findByIdSync(tokenId);
    if (
      !existing ||
      existing.consumedAt !== null ||
      existing.expiresAt.getTime() <= consumedAt.getTime()
    ) {
      return false;
    }

    existing.consumedAt = new Date(consumedAt);
    existing.updatedAt = new Date();
    return true;
  }

  public async consumeAndResetPassword(input: ConsumeAndResetPasswordInput): Promise<boolean> {
    const userRepo = this.userRepository;
    if (!userRepo) {
      return false;
    }

    return userRepo.runWithUserLock(input.userId, async () => {
      const existing = this.findByIdSync(input.tokenId);
      if (
        !existing ||
        existing.userId !== input.userId ||
        existing.consumedAt !== null ||
        existing.expiresAt.getTime() <= input.now.getTime()
      ) {
        return false;
      }

      const previousConsumedAt = existing.consumedAt;
      existing.consumedAt = new Date(input.now);
      existing.updatedAt = new Date(input.now);

      let previousUser: Awaited<ReturnType<InMemoryUserRepository['findById']>> = null;
      try {
        previousUser = await userRepo.findById(input.userId);
        if (!previousUser || previousUser.status === 'SUSPENDED') {
          existing.consumedAt = previousConsumedAt;
          existing.updatedAt = new Date();
          return false;
        }

        const updatedUser = await userRepo.updatePassword(input.userId, input.hashedPassword);
        if (!updatedUser) {
          existing.consumedAt = previousConsumedAt;
          existing.updatedAt = new Date();
          return false;
        }

        if (previousUser.status === 'UNVERIFIED') {
          await userRepo.markEmailVerified(input.userId);
        }

        await this.refreshTokenRepository?.revokeAllForUser(input.userId, input.now);
        return true;
      } catch (error) {
        existing.consumedAt = previousConsumedAt;
        existing.updatedAt = new Date();
        if (previousUser) {
          await userRepo
            .update(input.userId, {
              password: previousUser.password,
              status: previousUser.status,
              tokenVersion: previousUser.tokenVersion,
            })
            .catch(() => {});
        }
        throw error;
      }
    });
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
