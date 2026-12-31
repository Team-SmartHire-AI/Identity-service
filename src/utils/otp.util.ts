import { createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';

const OTP_MIN_VALUE = 0;
const OTP_MAX_VALUE = 1_000_000;
const OTP_LENGTH = 6;
const RESET_TOKEN_BYTES = 32;

export function generateNumericOtp(): string {
  return randomInt(OTP_MIN_VALUE, OTP_MAX_VALUE).toString().padStart(OTP_LENGTH, '0');
}

export function generateResetToken(): string {
  return randomBytes(RESET_TOKEN_BYTES).toString('hex');
}

export function hashHmacSha256(value: string, secret: string): string {
  return createHmac('sha256', secret).update(value).digest('hex');
}

export function hashOtp(otp: string, secret: string): string {
  return hashHmacSha256(otp, secret);
}

export function verifyOtpHmac(submittedOtp: string, storedHash: string, secret: string): boolean {
  const computedHash = hashOtp(submittedOtp, secret);
  const computedBuffer = Buffer.from(computedHash, 'hex');
  const storedBuffer = Buffer.from(storedHash, 'hex');

  if (computedBuffer.length !== storedBuffer.length) {
    return false;
  }

  return timingSafeEqual(computedBuffer, storedBuffer);
}
