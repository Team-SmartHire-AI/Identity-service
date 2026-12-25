import type {
  AuthLoginResult,
  LoginRequestDto,
  RegisterRequestDto,
  RegisterResponseDto,
} from '../../dtos/auth.dto.js';

export interface IAuthService {
  register(input: RegisterRequestDto): Promise<RegisterResponseDto>;
  login(input: LoginRequestDto): Promise<AuthLoginResult>;
}
