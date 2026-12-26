export type OtpPurpose = 'EMAIL_VERIFICATION' | 'PASSWORD_RESET';

export interface OtpRecord {
  id: string;
  userId: string;
  purpose: OtpPurpose;
  otpHash: string;
  expiresAt: Date;
  attempts: number;
  consumedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface CreateOtpInput {
  userId: string;
  purpose?: OtpPurpose;
  otpHash: string;
  expiresAt: Date;
}
