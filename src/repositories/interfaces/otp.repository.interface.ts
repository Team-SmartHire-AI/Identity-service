import type { CreateOtpInput, OtpRecord } from '../../models/otp.model.js';
import type { User } from '../../models/user.model.js';

export interface IOtpRepository {
  findLatestByUserId(userId: string): Promise<OtpRecord | null>;
  replaceUserOtpWithCooldown(
    input: CreateOtpInput,
    cooldownSeconds: number,
    now?: Date,
  ): Promise<OtpRecord | null>;
  incrementAttempts(id: string): Promise<OtpRecord | null>;
  consumeOtpIfValid(id: string, now: Date, maxAttempts: number): Promise<OtpRecord | null>;
  consumeAndVerifyUser(
    otpId: string,
    userId: string,
    now: Date,
    maxAttempts: number,
  ): Promise<User | null>;
  deleteExpired(now: Date): Promise<number>;
}
