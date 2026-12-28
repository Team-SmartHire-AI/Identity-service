import { and, eq, gt, isNull, lte, sql } from 'drizzle-orm';
import type { Database } from '../../db/index.js';
import { refreshTokens, users } from '../../db/schema/index.js';
import type {
  CreateRefreshTokenInput,
  RefreshTokenRecord,
} from '../../models/refresh-token.model.js';
import type {
  CreateLoginSessionInput,
  IRefreshTokenRepository,
  RotateRefreshTokenInput,
} from '../interfaces/refresh-token.repository.interface.js';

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

  public async createLoginSession(
    input: CreateLoginSessionInput,
  ): Promise<RefreshTokenRecord | null> {
    return this.db.transaction(async (tx) => {
      const [lockedUser] = await tx
        .select({
          id: users.id,
          password: users.password,
          status: users.status,
          tokenVersion: users.tokenVersion,
        })
        .from(users)
        .where(eq(users.id, input.userId))
        .limit(1)
        .for('update');

      if (
        !lockedUser ||
        lockedUser.status !== 'ACTIVE' ||
        lockedUser.password !== input.expectedPasswordHash ||
        lockedUser.tokenVersion !== input.expectedTokenVersion
      ) {
        return null;
      }

      const [created] = await tx
        .insert(refreshTokens)
        .values({
          userId: input.userId,
          tokenHash: input.tokenHash,
          expiresAt: input.expiresAt,
          revokedAt: null,
          replacedByTokenHash: null,
          createdAt: input.now,
          updatedAt: input.now,
        })
        .returning();

      if (!created) {
        throw new Error('PostgreSQL insert did not return a refresh token record');
      }

      return created;
    });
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

  public async rotateToken(input: RotateRefreshTokenInput): Promise<RefreshTokenRecord | null> {
    return this.db.transaction(async (tx) => {
      const [lockedUser] = await tx
        .select({
          id: users.id,
          status: users.status,
          tokenVersion: users.tokenVersion,
        })
        .from(users)
        .where(eq(users.id, input.userId))
        .limit(1)
        .for('update');

      if (
        !lockedUser ||
        lockedUser.status !== 'ACTIVE' ||
        lockedUser.tokenVersion !== input.expectedTokenVersion
      ) {
        return null;
      }

      const [revoked] = await tx
        .update(refreshTokens)
        .set({
          revokedAt: input.now,
          replacedByTokenHash: input.nextTokenHash,
        })
        .where(
          and(
            eq(refreshTokens.tokenHash, input.currentTokenHash),
            eq(refreshTokens.userId, input.userId),
            isNull(refreshTokens.revokedAt),
            gt(refreshTokens.expiresAt, input.now),
          ),
        )
        .returning({ id: refreshTokens.id });

      if (!revoked) {
        return null;
      }

      const [created] = await tx
        .insert(refreshTokens)
        .values({
          userId: input.userId,
          tokenHash: input.nextTokenHash,
          expiresAt: input.nextExpiresAt,
          revokedAt: null,
          replacedByTokenHash: null,
        })
        .returning();

      if (!created) {
        throw new Error('PostgreSQL insert did not return a rotated refresh token record');
      }

      return created;
    });
  }

  public async revokeFamily(userId: string, tokenHash: string, now: Date): Promise<void> {
    await this.db.transaction(async (tx) => {
      // Serialize with rotation so a successor cannot escape the revocation.
      await tx.select({ id: users.id }).from(users).where(eq(users.id, userId)).for('update');
      await tx.execute(sql`
        WITH RECURSIVE family AS (
          SELECT token_hash, replaced_by_token_hash FROM refresh_tokens
          WHERE user_id = ${userId} AND token_hash = ${tokenHash}
          UNION
          SELECT t.token_hash, t.replaced_by_token_hash FROM refresh_tokens t
          JOIN family f ON t.token_hash = f.replaced_by_token_hash
          WHERE t.user_id = ${userId}
        )
        UPDATE refresh_tokens SET revoked_at = ${now.toISOString()}, updated_at = now()
        WHERE user_id = ${userId} AND revoked_at IS NULL
          AND token_hash IN (SELECT token_hash FROM family)
      `);
    });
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
