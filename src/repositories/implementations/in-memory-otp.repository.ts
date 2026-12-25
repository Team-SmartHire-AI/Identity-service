import { randomUUID } from 'node:crypto';
import type { CreateOtpInput, OtpRecord } from '../../models/otp.model.js';
import type { User } from '../../models/user.model.js';
import type { IOtpRepository } from '../interfaces/otp.repository.interface.js';
import type { IUserRepository } from '../interfaces/user.repository.interface.js';

export class InMemoryOtpRepository implements IOtpRepository {
  private readonly records: OtpRecord[] = [];

  constructor(private readonly userRepository?: IUserRepository) {}

  private clone(record: OtpRecord): OtpRecord {
    return {
      ...record,
      expiresAt: new Date(record.expiresAt),
      consumedAt: record.consumedAt ? new Date(record.consumedAt) : null,
      createdAt: new Date(record.createdAt),
      updatedAt: new Date(record.updatedAt),
    };
  }

  public async findLatestByUserId(userId: string): Promise<OtpRecord | null> {
    const matching = this.records
      .filter((record) => record.userId === userId)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());

    const latest = matching[0];
    return latest ? this.clone(latest) : null;
  }

  public async replaceUserOtpWithCooldown(
    input: CreateOtpInput,
    cooldownSeconds: number,
    now: Date = new Date(),
  ): Promise<OtpRecord | null> {
    const existingIndex = this.records.findIndex((record) => record.userId === input.userId);
    const existing = existingIndex >= 0 ? this.records[existingIndex] : undefined;

    if (
      existing &&
      now.getTime() - existing.createdAt.getTime() < cooldownSeconds * 1000
    ) {
      return null;
    }

    if (existingIndex >= 0) {
      this.records.splice(existingIndex, 1);
    }

    const created: OtpRecord = {
      id: randomUUID(),
      userId: input.userId,
      otpHash: input.otpHash,
      expiresAt: new Date(input.expiresAt),
      attempts: 0,
      consumedAt: null,
      createdAt: new Date(now),
      updatedAt: new Date(now),
    };

    this.records.push(created);
    return this.clone(created);
  }

  public async incrementAttempts(id: string): Promise<OtpRecord | null> {
    const target = this.records.find((record) => record.id === id);
    if (!target) {
      return null;
    }

    target.attempts += 1;
    target.updatedAt = new Date();
    return this.clone(target);
  }

  public async consumeOtpIfValid(
    id: string,
    now: Date,
    maxAttempts: number,
  ): Promise<OtpRecord | null> {
    const target = this.records.find((record) => record.id === id);
    if (!target) {
      return null;
    }

    if (
      target.consumedAt !== null ||
      target.expiresAt.getTime() <= now.getTime() ||
      target.attempts >= maxAttempts
    ) {
      return null;
    }

    target.consumedAt = new Date(now);
    target.updatedAt = new Date();
    return this.clone(target);
  }

  public async consumeAndVerifyUser(
    otpId: string,
    userId: string,
    now: Date,
    maxAttempts: number,
  ): Promise<User | null> {
    const target = this.records.find((record) => record.id === otpId && record.userId === userId);
    if (!target) {
      return null;
    }

    if (
      target.consumedAt !== null ||
      target.expiresAt.getTime() <= now.getTime() ||
      target.attempts >= maxAttempts
    ) {
      return null;
    }

    const previousConsumedAt = target.consumedAt;
    target.consumedAt = new Date(now);
    target.updatedAt = new Date();

    if (!this.userRepository) {
      return null;
    }

    try {
      const verifiedUser = await this.userRepository.markEmailVerified(userId);
      if (!verifiedUser) {
        target.consumedAt = previousConsumedAt;
        return null;
      }
      return verifiedUser;
    } catch (error) {
      target.consumedAt = previousConsumedAt;
      throw error;
    }
  }

  public async deleteExpired(now: Date): Promise<number> {
    let removed = 0;
    for (let i = this.records.length - 1; i >= 0; i -= 1) {
      const record = this.records[i];
      if (record && record.expiresAt.getTime() < now.getTime()) {
        this.records.splice(i, 1);
        removed += 1;
      }
    }
    return removed;
  }
}
