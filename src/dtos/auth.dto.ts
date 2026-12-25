import type { UserStatus } from '../models/user.model.js';

export interface RegisterRequestDto {
  fullName: string;
  email: string;
  password: string;
  role?: 'candidate';
}

export interface LoginRequestDto {
  email: string;
  password: string;
}

export interface AuthUserDto {
  id: string;
  name: string;
  email: string;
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
