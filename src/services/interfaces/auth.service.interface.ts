import type {
  AuthLoginResult,
  ForgotPasswordRequestDto,
  LoginRequestDto,
  RecruiterRegisterRequestDto,
  RegisterRequestDto,
  RegisterResponseDto,
  ResendOtpRequestDto,
  ResetPasswordRequestDto,
  VerifyOtpRequestDto,
  VerifyOtpResponseDto,
} from '../../dtos/auth.dto.js';

export interface LogoutParams {
  refreshToken: string | null;
  accessToken?: string | null;
  allSessions?: boolean;
}

export interface IAuthService {
  register(input: RegisterRequestDto): Promise<RegisterResponseDto>;
  registerRecruiter(input: RecruiterRegisterRequestDto): Promise<RegisterResponseDto>;
  login(input: LoginRequestDto): Promise<AuthLoginResult>;
  refreshToken(refreshToken: string | null): Promise<AuthLoginResult>;
  logout(params: LogoutParams): Promise<void>;
  verifyOtp(input: VerifyOtpRequestDto): Promise<VerifyOtpResponseDto>;
  resendOtp(input: ResendOtpRequestDto): Promise<void>;
  forgotPassword(input: ForgotPasswordRequestDto): Promise<void>;
  resetPassword(input: ResetPasswordRequestDto): Promise<void>;
}
