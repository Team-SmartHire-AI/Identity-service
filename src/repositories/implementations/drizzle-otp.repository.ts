import { and, desc, eq, gt, isNull, lt, sql } from 'drizzle-orm';
import type { Database } from '../../db/index.js';
import { otps, users } from '../../db/schema/index.js';
import type { CreateOtpInput, OtpRecord } from '../../models/otp.model.js';
import type { User } from '../../models/user.model.js';
import type { IOtpRepository } from '../interfaces/otp.repository.interface.js';

export class DrizzleOtpRepository implements IOtpRepository {
  constructor(private readonly db: Database) { }

  public async findLatestByUserId(userId: string): Promise<OtpRecord | null> {
    const [found] = await this.db
      .select()
      .from(otps)
      .where(eq(otps.userId, userId))
      .orderBy(desc(otps.createdAt))
      .limit(1);

    return found ?? null;
  }

  public async replaceUserOtpWithCooldown(
    input: CreateOtpInput,
    cooldownSeconds: number,
    now: Date = new Date(),
  ): Promise<OtpRecord | null> {
    const cooldownCutoff = new Date(now.getTime() - cooldownSeconds * 1000);
    const [replaced] = await this.db
      .insert(otps)
      .values({
        userId: input.userId,
        otpHash: input.otpHash,
        expiresAt: input.expiresAt,
        attempts: 0,
        consumedAt: null,
        createdAt: now,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: otps.userId,
        set: {
          otpHash: input.otpHash,
          expiresAt: input.expiresAt,
          attempts: 0,
          consumedAt: null,
          createdAt: now,
          updatedAt: now,
        },
        where: sql`${otps.createdAt} <= ${cooldownCutoff}`,
      })
      .returning();

    return replaced ?? null;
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

  public async consumeAndVerifyUser(
    otpId: string,
    userId: string,
    now: Date,
    maxAttempts: number,
  ): Promise<User | null> {
    return this.db.transaction(async (tx) => {
      const [consumed] = await tx
        .update(otps)
        .set({
          consumedAt: now,
        })
        .where(
          and(
            eq(otps.id, otpId),
            eq(otps.userId, userId),
            isNull(otps.consumedAt),
            gt(otps.expiresAt, now),
            lt(otps.attempts, maxAttempts),
          ),
        )
        .returning();

      if (!consumed) {
        return null;
      }

      const [verifiedUser] = await tx
        .update(users)
        .set({ status: 'ACTIVE' })
        .where(and(eq(users.id, userId), eq(users.status, 'UNVERIFIED')))
        .returning();

      if (!verifiedUser) {
        throw new Error('Failed to activate user account during OTP verification');
      }

      return verifiedUser;
    });
  }

  public async deleteExpired(now: Date): Promise<number> {
    const deleted = await this.db
      .delete(otps)
      .where(lt(otps.expiresAt, now))
      .returning({ id: otps.id });

    return deleted.length;
  }
}
