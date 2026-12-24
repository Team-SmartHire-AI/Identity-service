import { and, eq, isNull, lte } from 'drizzle-orm';
import type { Database } from '../../db/index.js';
import { refreshTokens } from '../../db/schema/index.js';
import type {
  CreateRefreshTokenInput,
  RefreshTokenRecord,
} from '../../models/refresh-token.model.js';
import type { IRefreshTokenRepository } from '../interfaces/refresh-token.repository.interface.js';

export class DrizzleRefreshTokenRepository implements IRefreshTokenRepository {
  constructor(private readonly db: Database) {}

  public async findAll(): Promise<RefreshTokenRecord[]> {
    return this.db.select().from(refreshTokens);
  }

  public async findById(id: string): Promise<RefreshTokenRecord | null> {
    const [found] = await this.db
      .select()
      .from(refreshTokens)
      .where(eq(refreshTokens.id, id))
      .limit(1);
    return found ?? null;
  }

  public async findByTokenHash(tokenHash: string): Promise<RefreshTokenRecord | null> {
    const [found] = await this.db
      .select()
      .from(refreshTokens)
      .where(eq(refreshTokens.tokenHash, tokenHash))
      .limit(1);
    return found ?? null;
  }

  public async create(item: RefreshTokenRecord): Promise<RefreshTokenRecord> {
    return this.createToken({
      userId: item.userId,
      tokenHash: item.tokenHash,
      expiresAt: item.expiresAt,
    });
  }

  public async createToken(input: CreateRefreshTokenInput): Promise<RefreshTokenRecord> {
    const [created] = await this.db
      .insert(refreshTokens)
      .values({
        userId: input.userId,
        tokenHash: input.tokenHash,
        expiresAt: input.expiresAt,
        revokedAt: null,
        replacedByTokenHash: null,
      })
      .returning();

    if (!created) {
      throw new Error('PostgreSQL insert did not return a refresh token record');
    }

    return created;
  }

  public async update(
    id: string,
    data: Partial<RefreshTokenRecord>,
  ): Promise<RefreshTokenRecord | null> {
    const [updated] = await this.db
      .update(refreshTokens)
      .set(data)
      .where(eq(refreshTokens.id, id))
      .returning();
    return updated ?? null;
  }

  public async revokeByTokenHash(
    tokenHash: string,
    revokedAt: Date,
    replacedByTokenHash: string | null = null,
  ): Promise<boolean> {
    const updated = await this.db
      .update(refreshTokens)
      .set({
        revokedAt,
        replacedByTokenHash,
      })
      .where(and(eq(refreshTokens.tokenHash, tokenHash), isNull(refreshTokens.revokedAt)))
      .returning({ id: refreshTokens.id });

    return updated.length > 0;
  }

  public async revokeAllForUser(userId: string, revokedAt: Date): Promise<number> {
    const updated = await this.db
      .update(refreshTokens)
      .set({ revokedAt })
      .where(and(eq(refreshTokens.userId, userId), isNull(refreshTokens.revokedAt)))
      .returning({ id: refreshTokens.id });

    return updated.length;
  }

  public async delete(id: string): Promise<boolean> {
    const deleted = await this.db
      .delete(refreshTokens)
      .where(eq(refreshTokens.id, id))
      .returning({ id: refreshTokens.id });
    return deleted.length > 0;
  }

  public async deleteExpired(referenceDate: Date): Promise<number> {
    const deleted = await this.db
      .delete(refreshTokens)
      .where(lte(refreshTokens.expiresAt, referenceDate))
      .returning({ id: refreshTokens.id });
    return deleted.length;
  }
}
