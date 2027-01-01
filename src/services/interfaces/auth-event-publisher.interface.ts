import type { AuthUserDto } from '../../dtos/auth.dto';
import type { OtpPurpose } from '../../models/otp.model';

export interface OtpEmailNotificationPayload {
  userId: string;
  email: string;
  name: string;
  otp: string;
  expiresAt: string;
  purpose: OtpPurpose;
}

export interface PasswordResetNotificationPayload {
  userId: string;
  email: string;
  name: string;
  resetToken: string;
  resetUrl: string;
  expiresAt: string;
  purpose: 'PASSWORD_RESET';
}

export interface IAuthEventPublisher {
  publishUserRegistered(user: AuthUserDto): Promise<void>;
  publishOtpEmailRequested(payload: OtpEmailNotificationPayload): Promise<void>;
  publishPasswordResetRequested(payload: PasswordResetNotificationPayload): Promise<void>;
}
