import { and, desc, eq, gt, isNull, lt, lte, sql } from 'drizzle-orm';
import type { Database } from '../../db/index.js';
import { emailOtps, users } from '../../db/schema/index.js';
import type { CreateOtpInput, OtpPurpose, OtpRecord } from '../../models/otp.model.js';
import type { User } from '../../models/user.model.js';
import type { IOtpRepository } from '../interfaces/otp.repository.interface.js';

export class DrizzleOtpRepository implements IOtpRepository {
  constructor(private readonly db: Database) {}

  public async findAll(): Promise<OtpRecord[]> {
    return this.db.select().from(emailOtps);
  }

  public async findById(id: string): Promise<OtpRecord | null> {
    const [found] = await this.db.select().from(emailOtps).where(eq(emailOtps.id, id)).limit(1);
    return found ?? null;
  }

  public async findLatestByUserId(
    userId: string,
    purpose: OtpPurpose = 'EMAIL_VERIFICATION',
  ): Promise<OtpRecord | null> {
    const [found] = await this.db
      .select()
      .from(emailOtps)
      .where(and(eq(emailOtps.userId, userId), eq(emailOtps.purpose, purpose)))
      .orderBy(desc(emailOtps.createdAt), desc(emailOtps.id))
      .limit(1);
    return found ?? null;
  }

  public async create(item: OtpRecord): Promise<OtpRecord> {
    return this.replaceUserOtp({
      userId: item.userId,
      purpose: item.purpose,
      otpHash: item.otpHash,
      expiresAt: item.expiresAt,
    });
  }

  public async replaceUserOtp(input: CreateOtpInput): Promise<OtpRecord> {
    const created = await this.replaceUserOtpWithCooldown(input, 0);
    if (!created) {
      throw new Error('PostgreSQL insert did not return an OTP record');
    }
    return created;
  }

  public async replaceUserOtpWithCooldown(
    input: CreateOtpInput,
    cooldownSeconds: number,
    now: Date = new Date(),
  ): Promise<OtpRecord | null> {
    const purpose: OtpPurpose = input.purpose ?? 'EMAIL_VERIFICATION';
    const cooldownCutoff = new Date(now.getTime() - cooldownSeconds * 1000);

    return this.db.transaction(async (tx) => {
      if (cooldownSeconds > 0) {
        const [latest] = await tx
          .select()
          .from(emailOtps)
          .where(and(eq(emailOtps.userId, input.userId), eq(emailOtps.purpose, purpose)))
          .orderBy(desc(emailOtps.createdAt), desc(emailOtps.id))
          .limit(1)
          .for('update');

        if (latest && latest.createdAt.getTime() > cooldownCutoff.getTime()) {
          return null;
        }
      }

      await tx
        .update(emailOtps)
        .set({ consumedAt: now })
        .where(
          and(
            eq(emailOtps.userId, input.userId),
            eq(emailOtps.purpose, purpose),
            isNull(emailOtps.consumedAt),
          ),
        );

      const [created] = await tx
        .insert(emailOtps)
        .values({
          userId: input.userId,
          purpose,
          otpHash: input.otpHash,
          expiresAt: input.expiresAt,
          attempts: 0,
          consumedAt: null,
          createdAt: now,
          updatedAt: now,
        })
        .returning();

      if (!created) {
        throw new Error('PostgreSQL insert did not return an OTP record');
      }

      return created;
    });
  }

  public async update(id: string, data: Partial<OtpRecord>): Promise<OtpRecord | null> {
    const [updated] = await this.db
      .update(emailOtps)
      .set(data)
      .where(eq(emailOtps.id, id))
      .returning();
    return updated ?? null;
  }

  public async incrementAttempts(otpId: string): Promise<OtpRecord | null> {
    const [updated] = await this.db
      .update(emailOtps)
      .set({ attempts: sql`${emailOtps.attempts} + 1` })
      .where(eq(emailOtps.id, otpId))
      .returning();
    return updated ?? null;
  }

  public async consumeOtpIfValid(
    otpId: string,
    consumedAt: Date,
    maxAttempts: number,
  ): Promise<boolean> {
    const updated = await this.db
      .update(emailOtps)
      .set({ consumedAt })
      .where(
        and(
          eq(emailOtps.id, otpId),
          isNull(emailOtps.consumedAt),
          gt(emailOtps.expiresAt, consumedAt),
          lt(emailOtps.attempts, maxAttempts),
        ),
      )
      .returning({ id: emailOtps.id });

    return updated.length > 0;
  }

  public async consumeAndVerifyUser(
    otpId: string,
    userId: string,
    now: Date,
    maxAttempts: number,
  ): Promise<User | null> {
    return this.db.transaction(async (tx) => {
      const [consumed] = await tx
        .update(emailOtps)
        .set({ consumedAt: now })
        .where(
          and(
            eq(emailOtps.id, otpId),
            eq(emailOtps.userId, userId),
            isNull(emailOtps.consumedAt),
            gt(emailOtps.expiresAt, now),
            lt(emailOtps.attempts, maxAttempts),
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

  public async delete(id: string): Promise<boolean> {
    const deleted = await this.db
      .delete(emailOtps)
      .where(eq(emailOtps.id, id))
      .returning({ id: emailOtps.id });
    return deleted.length > 0;
  }

  public async deleteExpired(referenceDate: Date): Promise<number> {
    const deleted = await this.db
      .delete(emailOtps)
      .where(lte(emailOtps.expiresAt, referenceDate))
      .returning({ id: emailOtps.id });
    return deleted.length;
  }
}
