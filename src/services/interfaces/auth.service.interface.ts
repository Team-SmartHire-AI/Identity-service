import type {
  AuthLoginResult,
  LoginRequestDto,
  RecruiterRegisterRequestDto,
  RegisterRequestDto,
  RegisterResponseDto,
} from '../../dtos/auth.dto.js';

export interface IAuthService {
  register(input: RegisterRequestDto): Promise<RegisterResponseDto>;
  registerRecruiter(input: RecruiterRegisterRequestDto): Promise<RegisterResponseDto>;
  login(input: LoginRequestDto): Promise<AuthLoginResult>;
}
