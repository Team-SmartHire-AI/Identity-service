import type { OtpPurpose } from '../models/otp.model.js';
import type { UserRole, UserStatus } from '../models/user.model.js';

export interface RegisterRequestDto {
  fullName: string;
  email: string;
  password: string;
  role?: 'candidate';
}

export interface RecruiterRegisterRequestDto {
  companyName: string;
  email: string;
  password: string;
}

export interface LoginRequestDto {
  email: string;
  password: string;
}

export interface AuthUserDto {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  status: UserStatus;
}

export interface RegisterResponseDto {
  user: AuthUserDto;
}

export interface LoginResponseDto {
  user: AuthUserDto;
  accessToken: string;
}

export interface AuthLoginResult {
  response: LoginResponseDto;
  refreshToken: string;
  refreshTokenMaxAgeMs: number;
}

export interface VerifyOtpRequestDto {
  email: string;
  otp: string;
  purpose?: OtpPurpose;
}

export interface VerifyOtpResponseDto {
  user: AuthUserDto;
  resetToken?: string;
}

export interface ResendOtpRequestDto {
  email: string;
  purpose?: OtpPurpose;
}

export interface ForgotPasswordRequestDto {
  email: string;
}

export interface ResetPasswordRequestDto {
  token: string;
  newPassword: string;
}

export interface LogoutRequestDto {
  allSessions?: boolean;
}
