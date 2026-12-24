export interface OtpRecord {
  id: string;
  userId: string;
  otpHash: string;
  expiresAt: Date;
  attempts: number;
  consumedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface CreateOtpInput {
  userId: string;
  otpHash: string;
  expiresAt: Date;
}
