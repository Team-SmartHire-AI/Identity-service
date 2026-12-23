import type {
  AuthLoginResult,
  LoginRequestDto,
  RecruiterRegisterRequestDto,
  RegisterRequestDto,
  RegisterResponseDto,
  ResendOtpRequestDto,
  VerifyOtpRequestDto,
  VerifyOtpResponseDto,
} from '../../dtos/auth.dto.js';

export interface IAuthService {
  register(input: RegisterRequestDto): Promise<RegisterResponseDto>;
  registerRecruiter(input: RecruiterRegisterRequestDto): Promise<RegisterResponseDto>;
  verifyOtp(input: VerifyOtpRequestDto): Promise<VerifyOtpResponseDto>;
  resendOtp(input: ResendOtpRequestDto): Promise<void>;
  login(input: LoginRequestDto): Promise<AuthLoginResult>;
}
