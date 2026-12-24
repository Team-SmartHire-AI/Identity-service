import { randomUUID } from 'node:crypto';
import type { CreateOtpInput, OtpPurpose, OtpRecord } from '../../src/models/otp.model.js';
import type { IOtpRepository } from '../../src/repositories/interfaces/otp.repository.interface.js';
import { BaseInMemoryRepository } from './base-in-memory.repository.js';

export class InMemoryOtpRepository
  extends BaseInMemoryRepository<OtpRecord, string>
  implements IOtpRepository
{
  constructor(initialData: readonly OtpRecord[] = []) {
    super(initialData);
  }

  protected override clone(item: OtpRecord): OtpRecord {
    return {
      ...item,
      expiresAt: new Date(item.expiresAt),
      consumedAt: item.consumedAt ? new Date(item.consumedAt) : null,
      createdAt: new Date(item.createdAt),
      updatedAt: new Date(item.updatedAt),
    };
  }

  public async findLatestByUserId(
    userId: string,
    purpose: OtpPurpose = 'EMAIL_VERIFICATION',
  ): Promise<OtpRecord | null> {
    const allOtps = await this.findAll();
    let latest: OtpRecord | null = null;
    for (const record of allOtps) {
      if (record.userId !== userId || record.purpose !== purpose) {
        continue;
      }
      if (!latest || record.createdAt.getTime() >= latest.createdAt.getTime()) {
        latest = record;
      }
    }
    return latest;
  }

  public async replaceUserOtp(input: CreateOtpInput): Promise<OtpRecord> {
    const now = new Date();
    const allOtps = await this.findAll();
    for (const record of allOtps) {
      if (
        record.userId === input.userId &&
        record.purpose === input.purpose &&
        record.consumedAt === null
      ) {
        await this.update(record.id, { consumedAt: now, updatedAt: now });
      }
    }

    const otpRecord: OtpRecord = {
      id: randomUUID(),
      userId: input.userId,
      purpose: input.purpose,
      otpHash: input.otpHash,
      expiresAt: new Date(input.expiresAt),
      attempts: 0,
      consumedAt: null,
      createdAt: now,
      updatedAt: now,
    };

    return this.create(otpRecord);
  }

  public async incrementAttempts(otpId: string): Promise<OtpRecord | null> {
    const existing = await this.findById(otpId);
    if (!existing) {
      return null;
    }

    return this.update(otpId, {
      attempts: existing.attempts + 1,
      updatedAt: new Date(),
    });
  }

  public async consumeOtpIfValid(
    otpId: string,
    consumedAt: Date,
    maxAttempts: number,
  ): Promise<boolean> {
    const existing = await this.findById(otpId);
    if (
      !existing ||
      existing.consumedAt !== null ||
      existing.expiresAt.getTime() <= consumedAt.getTime() ||
      existing.attempts >= maxAttempts
    ) {
      return false;
    }

    const updated = await this.update(otpId, {
      consumedAt: new Date(consumedAt),
      updatedAt: new Date(),
    });
    return updated !== null;
  }

  public async deleteExpired(referenceDate: Date): Promise<number> {
    const allOtps = await this.findAll();
    let deletedCount = 0;
    for (const record of allOtps) {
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
