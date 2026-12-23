import { and, desc, eq, gt, isNull, lt, sql } from 'drizzle-orm';
import type { Database } from '../../db/index.js';
import { otps } from '../../db/schema/index.js';
import type { CreateOtpInput, OtpRecord } from '../../models/otp.model.js';
import type { IOtpRepository } from '../interfaces/otp.repository.interface.js';

export class DrizzleOtpRepository implements IOtpRepository {
  constructor(private readonly db: Database) {}

  public async findLatestByUserId(userId: string): Promise<OtpRecord | null> {
    const [found] = await this.db
      .select()
      .from(otps)
      .where(eq(otps.userId, userId))
      .orderBy(desc(otps.createdAt))
      .limit(1);

    return found ?? null;
  }

  public async replaceUserOtp(input: CreateOtpInput): Promise<OtpRecord> {
    return this.db.transaction(async (tx) => {
      await tx.delete(otps).where(eq(otps.userId, input.userId));

      const [created] = await tx
        .insert(otps)
        .values({
          userId: input.userId,
          otpHash: input.otpHash,
          expiresAt: input.expiresAt,
        })
        .returning();

      if (!created) {
        throw new Error('PostgreSQL insert did not return an OTP record');
      }

      return created;
    });
  }

  public async incrementAttempts(id: string): Promise<OtpRecord | null> {
    const [updated] = await this.db
      .update(otps)
      .set({
        attempts: sql`${otps.attempts} + 1`,
      })
      .where(eq(otps.id, id))
      .returning();

    return updated ?? null;
  }

  public async consumeOtpIfValid(
    id: string,
    now: Date,
    maxAttempts: number,
  ): Promise<OtpRecord | null> {
    const [consumed] = await this.db
      .update(otps)
      .set({
        consumedAt: now,
      })
      .where(
        and(
          eq(otps.id, id),
          isNull(otps.consumedAt),
          gt(otps.expiresAt, now),
          lt(otps.attempts, maxAttempts),
        ),
      )
      .returning();

    return consumed ?? null;
  }

  public async deleteExpired(now: Date): Promise<number> {
    const deleted = await this.db
      .delete(otps)
      .where(lt(otps.expiresAt, now))
      .returning({ id: otps.id });

    return deleted.length;
  }
}
