import { and, desc, eq, gt, isNull, lte } from 'drizzle-orm';
import type { Database } from '../../db/index.js';
import { passwordResetTokens } from '../../db/schema/index.js';
import type {
  CreatePasswordResetTokenInput,
  PasswordResetTokenRecord,
} from '../../models/password-reset-token.model.js';
import type { IPasswordResetTokenRepository } from '../interfaces/password-reset-token.repository.interface.js';

export class DrizzlePasswordResetTokenRepository implements IPasswordResetTokenRepository {
  constructor(private readonly db: Database) {}

  public async findAll(): Promise<PasswordResetTokenRecord[]> {
    return this.db.select().from(passwordResetTokens);
  }

  public async findById(id: string): Promise<PasswordResetTokenRecord | null> {
    const [found] = await this.db
      .select()
      .from(passwordResetTokens)
      .where(eq(passwordResetTokens.id, id))
      .limit(1);
    return found ?? null;
  }

  public async findLatestByUserId(userId: string): Promise<PasswordResetTokenRecord | null> {
    const [found] = await this.db
      .select()
      .from(passwordResetTokens)
      .where(eq(passwordResetTokens.userId, userId))
      .orderBy(desc(passwordResetTokens.createdAt), desc(passwordResetTokens.id))
      .limit(1);
    return found ?? null;
  }

  public async findActiveByTokenHash(
    tokenHash: string,
    referenceDate: Date,
  ): Promise<PasswordResetTokenRecord | null> {
    const [found] = await this.db
      .select()
      .from(passwordResetTokens)
      .where(
        and(
          eq(passwordResetTokens.tokenHash, tokenHash),
          isNull(passwordResetTokens.consumedAt),
          gt(passwordResetTokens.expiresAt, referenceDate),
        ),
      )
      .limit(1);
    return found ?? null;
  }

  public async create(item: PasswordResetTokenRecord): Promise<PasswordResetTokenRecord> {
    return this.replaceUserToken({
      userId: item.userId,
      tokenHash: item.tokenHash,
      expiresAt: item.expiresAt,
    });
  }

  public async replaceUserToken(
    input: CreatePasswordResetTokenInput,
  ): Promise<PasswordResetTokenRecord> {
    const now = new Date();
    return this.db.transaction(async (tx) => {
      await tx
        .update(passwordResetTokens)
        .set({ consumedAt: now })
        .where(
          and(eq(passwordResetTokens.userId, input.userId), isNull(passwordResetTokens.consumedAt)),
        );

      const [created] = await tx
        .insert(passwordResetTokens)
        .values({
          userId: input.userId,
          tokenHash: input.tokenHash,
          expiresAt: input.expiresAt,
          consumedAt: null,
        })
        .returning();

      if (!created) {
        throw new Error('PostgreSQL insert did not return a password reset token record');
      }

      return created;
    });
  }

  public async update(
    id: string,
    data: Partial<PasswordResetTokenRecord>,
  ): Promise<PasswordResetTokenRecord | null> {
    const [updated] = await this.db
      .update(passwordResetTokens)
      .set(data)
      .where(eq(passwordResetTokens.id, id))
      .returning();
    return updated ?? null;
  }

  public async consumeTokenIfValid(tokenId: string, consumedAt: Date): Promise<boolean> {
    const updated = await this.db
      .update(passwordResetTokens)
      .set({ consumedAt })
      .where(
        and(
          eq(passwordResetTokens.id, tokenId),
          isNull(passwordResetTokens.consumedAt),
          gt(passwordResetTokens.expiresAt, consumedAt),
        ),
      )
      .returning({ id: passwordResetTokens.id });

    return updated.length > 0;
  }

  public async delete(id: string): Promise<boolean> {
    const deleted = await this.db
      .delete(passwordResetTokens)
      .where(eq(passwordResetTokens.id, id))
      .returning({ id: passwordResetTokens.id });
    return deleted.length > 0;
  }

  public async deleteExpired(referenceDate: Date): Promise<number> {
    const deleted = await this.db
      .delete(passwordResetTokens)
      .where(lte(passwordResetTokens.expiresAt, referenceDate))
      .returning({ id: passwordResetTokens.id });
    return deleted.length;
  }
}
