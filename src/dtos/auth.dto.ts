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
}

export interface VerifyOtpResponseDto {
  user: AuthUserDto;
}

export interface ResendOtpRequestDto {
  email: string;
}

export interface OtpRequestedEventDto {
  userId: string;
  email: string;
  name: string;
  otp: string;
  expiresInMinutes: number;
}
