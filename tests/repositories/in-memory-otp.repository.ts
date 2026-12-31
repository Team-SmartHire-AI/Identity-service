import { randomUUID } from 'node:crypto';
import type { CreateOtpInput, OtpPurpose, OtpRecord } from '../../src/models/otp.model.js';
import type { User } from '../../src/models/user.model.js';
import type { IOtpRepository } from '../../src/repositories/interfaces/otp.repository.interface.js';
import type { IUserRepository } from '../../src/repositories/interfaces/user.repository.interface.js';
import { BaseInMemoryRepository } from './base-in-memory.repository.js';

export class InMemoryOtpRepository
  extends BaseInMemoryRepository<OtpRecord, string>
  implements IOtpRepository
{
  private readonly userRepository?: IUserRepository;

  constructor(userRepositoryOrInitialData?: IUserRepository | readonly OtpRecord[]) {
    super(Array.isArray(userRepositoryOrInitialData) ? userRepositoryOrInitialData : []);
    if (userRepositoryOrInitialData && !Array.isArray(userRepositoryOrInitialData)) {
      this.userRepository = userRepositoryOrInitialData as IUserRepository;
    }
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

  private findLatestSync(userId: string, purpose: OtpPurpose): OtpRecord | undefined {
    let latest: OtpRecord | undefined;
    for (const record of this.getAllSync()) {
      if (record.userId !== userId || record.purpose !== purpose) {
        continue;
      }
      if (!latest || record.createdAt.getTime() >= latest.createdAt.getTime()) {
        latest = record;
      }
    }
    return latest;
  }

  public async findLatestByUserId(
    userId: string,
    purpose: OtpPurpose = 'EMAIL_VERIFICATION',
  ): Promise<OtpRecord | null> {
    const latest = this.findLatestSync(userId, purpose);
    return latest ? this.clone(latest) : null;
  }

  public async replaceUserOtp(input: CreateOtpInput): Promise<OtpRecord> {
    const created = await this.replaceUserOtpWithCooldown(input, 0);
    if (!created) {
      throw new Error('Failed to create in-memory OTP record');
    }
    return created;
  }

  public async replaceUserOtpWithCooldown(
    input: CreateOtpInput,
    cooldownSeconds: number,
    now: Date = new Date(),
  ): Promise<OtpRecord | null> {
    const purpose: OtpPurpose = input.purpose ?? 'EMAIL_VERIFICATION';
    const latest = this.findLatestSync(input.userId, purpose);

    if (
      cooldownSeconds > 0 &&
      latest &&
      now.getTime() - latest.createdAt.getTime() < cooldownSeconds * 1000
    ) {
      return null;
    }

    for (const record of this.getAllSync()) {
      if (
        record.userId === input.userId &&
        record.purpose === purpose &&
        record.consumedAt === null
      ) {
        record.consumedAt = new Date(now);
        record.updatedAt = new Date(now);
      }
    }

    const otpRecord: OtpRecord = {
      id: randomUUID(),
      userId: input.userId,
      purpose,
      otpHash: input.otpHash,
      expiresAt: new Date(input.expiresAt),
      attempts: 0,
      consumedAt: null,
      createdAt: new Date(now),
      updatedAt: new Date(now),
    };

    return this.pushSync(otpRecord);
  }

  public async incrementAttempts(otpId: string): Promise<OtpRecord | null> {
    const existing = this.findByIdSync(otpId);
    if (!existing) {
      return null;
    }

    existing.attempts += 1;
    existing.updatedAt = new Date();
    return this.clone(existing);
  }

  public async consumeOtpIfValid(
    otpId: string,
    consumedAt: Date,
    maxAttempts: number,
  ): Promise<boolean> {
    const existing = this.findByIdSync(otpId);
    if (
      !existing ||
      existing.consumedAt !== null ||
      existing.expiresAt.getTime() <= consumedAt.getTime() ||
      existing.attempts >= maxAttempts
    ) {
      return false;
    }

    existing.consumedAt = new Date(consumedAt);
    existing.updatedAt = new Date();
    return true;
  }

  public async consumeAndVerifyUser(
    otpId: string,
    userId: string,
    now: Date,
    maxAttempts: number,
  ): Promise<User | null> {
    const existing = this.findByIdSync(otpId);
    if (
      !existing ||
      existing.userId !== userId ||
      existing.consumedAt !== null ||
      existing.expiresAt.getTime() <= now.getTime() ||
      existing.attempts >= maxAttempts ||
      !this.userRepository
    ) {
      return null;
    }

    const previousConsumedAt = existing.consumedAt;
    existing.consumedAt = new Date(now);
    existing.updatedAt = new Date(now);

    try {
      const verifiedUser = await this.userRepository.markEmailVerified(userId);
      if (!verifiedUser) {
        existing.consumedAt = previousConsumedAt;
        existing.updatedAt = new Date();
        return null;
      }
      return verifiedUser;
    } catch (error) {
      existing.consumedAt = previousConsumedAt;
      existing.updatedAt = new Date();
      throw error;
    }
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
