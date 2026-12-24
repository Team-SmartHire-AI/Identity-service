import type {
  AuthLoginResult,
  ForgotPasswordRequestDto,
  LoginRequestDto,
  RegisterRequestDto,
  RegisterResponseDto,
  ResendOtpRequestDto,
  ResetPasswordRequestDto,
  VerifyOtpRequestDto,
  VerifyOtpResponseDto,
} from '../../dtos/auth.dto.js';

export interface IAuthService {
  register(input: RegisterRequestDto): Promise<RegisterResponseDto>;
  login(input: LoginRequestDto): Promise<AuthLoginResult>;
  verifyOtp(input: VerifyOtpRequestDto): Promise<VerifyOtpResponseDto>;
  resendOtp(input: ResendOtpRequestDto): Promise<void>;
  forgotPassword(input: ForgotPasswordRequestDto): Promise<void>;
  resetPassword(input: ResetPasswordRequestDto): Promise<void>;
}
