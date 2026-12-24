import type { CreateOtpInput, OtpRecord } from '../../models/otp.model.js';
import type { IBaseRepository } from './base.repository.interface.js';

export interface IOtpRepository extends IBaseRepository<OtpRecord, string> {
  findLatestByUserId(userId: string): Promise<OtpRecord | null>;
  replaceUserOtp(input: CreateOtpInput): Promise<OtpRecord>;
  incrementAttempts(otpId: string): Promise<OtpRecord | null>;
  consumeOtpIfValid(otpId: string, consumedAt: Date, maxAttempts: number): Promise<boolean>;
  deleteExpired(referenceDate: Date): Promise<number>;
}
