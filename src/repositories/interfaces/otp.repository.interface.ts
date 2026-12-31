import type { CreateOtpInput, OtpPurpose, OtpRecord } from '../../models/otp.model.js';
import type { User } from '../../models/user.model.js';
import type { IBaseRepository } from './base.repository.interface.js';

export interface IOtpRepository extends IBaseRepository<OtpRecord, string> {
  findLatestByUserId(userId: string, purpose?: OtpPurpose): Promise<OtpRecord | null>;
  replaceUserOtp(input: CreateOtpInput): Promise<OtpRecord>;
  replaceUserOtpWithCooldown(
    input: CreateOtpInput,
    cooldownSeconds: number,
    now?: Date,
  ): Promise<OtpRecord | null>;
  incrementAttempts(otpId: string): Promise<OtpRecord | null>;
  consumeOtpIfValid(otpId: string, consumedAt: Date, maxAttempts: number): Promise<boolean>;
  consumeAndVerifyUser(
    otpId: string,
    userId: string,
    now: Date,
    maxAttempts: number,
  ): Promise<User | null>;
  deleteExpired(referenceDate: Date): Promise<number>;
}
