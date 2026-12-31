import { randomUUID } from 'node:crypto';
import type {
  CreateRefreshTokenInput,
  RefreshTokenRecord,
} from '../../src/models/refresh-token.model.ts';
import type {
  CreateLoginSessionInput,
  IRefreshTokenRepository,
  RotateRefreshTokenInput,
} from '../../src/repositories/interfaces/refresh-token.repository.interface.ts';
import { BaseInMemoryRepository } from './base-in-memory.repository.ts';
import type { InMemoryUserRepository } from './in-memory-user.repository.ts';

export class InMemoryRefreshTokenRepository
  extends BaseInMemoryRepository<RefreshTokenRecord, string>
  implements IRefreshTokenRepository
{
  private readonly userRepository?: InMemoryUserRepository;

  constructor(
    userRepositoryOrInitialData?: InMemoryUserRepository | readonly RefreshTokenRecord[],
  ) {
    super(Array.isArray(userRepositoryOrInitialData) ? userRepositoryOrInitialData : []);
    if (userRepositoryOrInitialData && !Array.isArray(userRepositoryOrInitialData)) {
      this.userRepository = userRepositoryOrInitialData as InMemoryUserRepository;
    }
  }

  protected override clone(item: RefreshTokenRecord): RefreshTokenRecord {
    return {
      ...item,
      expiresAt: new Date(item.expiresAt),
      revokedAt: item.revokedAt ? new Date(item.revokedAt) : null,
      createdAt: new Date(item.createdAt),
      updatedAt: new Date(item.updatedAt),
    };
  }

  private async withOptionalUserLock<T>(userId: string, operation: () => Promise<T>): Promise<T> {
    if (this.userRepository) {
      return this.userRepository.runWithUserLock(userId, operation);
    }
    return operation();
  }

  public async createToken(input: CreateRefreshTokenInput): Promise<RefreshTokenRecord> {
    const now = new Date();
    const record: RefreshTokenRecord = {
      id: randomUUID(),
      userId: input.userId,
      tokenHash: input.tokenHash,
      expiresAt: new Date(input.expiresAt),
      revokedAt: null,
      replacedByTokenHash: null,
      createdAt: now,
      updatedAt: now,
    };

    return this.create(record);
  }

  public async createLoginSession(
    input: CreateLoginSessionInput,
  ): Promise<RefreshTokenRecord | null> {
    return this.withOptionalUserLock(input.userId, async () => {
      if (this.userRepository) {
        const currentUser = await this.userRepository.findById(input.userId);
        if (
          !currentUser ||
          currentUser.status !== 'ACTIVE' ||
          currentUser.password !== input.expectedPasswordHash ||
          currentUser.tokenVersion !== input.expectedTokenVersion
        ) {
          return null;
        }
      }

      const record: RefreshTokenRecord = {
        id: randomUUID(),
        userId: input.userId,
        tokenHash: input.tokenHash,
        expiresAt: new Date(input.expiresAt),
        revokedAt: null,
        replacedByTokenHash: null,
        createdAt: new Date(input.now),
        updatedAt: new Date(input.now),
      };

      return this.pushSync(record);
    });
  }

  public async findByTokenHash(tokenHash: string): Promise<RefreshTokenRecord | null> {
    const allTokens = await this.findAll();
    return allTokens.find((record) => record.tokenHash === tokenHash) ?? null;
  }

  public async revokeByTokenHash(
    tokenHash: string,
    revokedAt: Date,
    replacedByTokenHash: string | null = null,
  ): Promise<boolean> {
    const existing = await this.findByTokenHash(tokenHash);
    if (!existing || existing.revokedAt !== null) {
      return false;
    }

    const updated = await this.update(existing.id, {
      revokedAt: new Date(revokedAt),
      replacedByTokenHash,
      updatedAt: new Date(),
    });
    return updated !== null;
  }

  public async rotateToken(input: RotateRefreshTokenInput): Promise<RefreshTokenRecord | null> {
    return this.withOptionalUserLock(input.userId, async () => {
      if (this.userRepository) {
        const currentUser = await this.userRepository.findById(input.userId);
        if (
          !currentUser ||
          currentUser.status !== 'ACTIVE' ||
          currentUser.tokenVersion !== input.expectedTokenVersion
        ) {
          return null;
        }
      }

      const existing = this.getAllSync().find(
        (record) =>
          record.tokenHash === input.currentTokenHash &&
          record.userId === input.userId &&
          record.revokedAt === null &&
          record.expiresAt.getTime() > input.now.getTime(),
      );
      if (!existing) {
        return null;
      }

      existing.revokedAt = new Date(input.now);
      existing.replacedByTokenHash = input.nextTokenHash;
      existing.updatedAt = new Date(input.now);

      const nextRecord: RefreshTokenRecord = {
        id: randomUUID(),
        userId: input.userId,
        tokenHash: input.nextTokenHash,
        expiresAt: new Date(input.nextExpiresAt),
        revokedAt: null,
        replacedByTokenHash: null,
        createdAt: new Date(input.now),
        updatedAt: new Date(input.now),
      };

      return this.pushSync(nextRecord);
    });
  }

  public async revokeFamily(userId: string, tokenHash: string, now: Date): Promise<void> {
    const seen = new Set<string>();
    let hash: string | null = tokenHash;
    while (hash && !seen.has(hash)) {
      seen.add(hash);
      const token = await this.findByTokenHash(hash);
      if (!token || token.userId !== userId) return;
      await this.revokeByTokenHash(hash, now);
      hash = token.replacedByTokenHash;
    }
  }

  public async revokeAllForUser(userId: string, revokedAt: Date): Promise<number> {
    const allTokens = await this.findAll();
    let revokedCount = 0;
    for (const record of allTokens) {
      if (record.userId === userId && record.revokedAt === null) {
        const updated = await this.update(record.id, {
          revokedAt: new Date(revokedAt),
          updatedAt: new Date(),
        });
        if (updated) {
          revokedCount += 1;
        }
      }
    }
    return revokedCount;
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
