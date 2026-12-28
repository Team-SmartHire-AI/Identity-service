import { RESPONSE_MESSAGES } from '../constants/index.js';
import type { AuthLoginResult, LoginRequestDto } from '../dtos/auth.dto.js';
import { AppError } from '../errors/app.error.js';
import type { IUserRepository } from '../repositories/interfaces/user.repository.interface.js';
import type { IPasswordHasher } from './interfaces/password-hasher.interface.js';
import type { ILoginSessionService } from './login-session.service.js';

export interface IAdminLoginService {
  login(input: LoginRequestDto): Promise<AuthLoginResult>;
}

export class AdminLoginService implements IAdminLoginService {
  constructor(
    private readonly users: Pick<IUserRepository, 'findByEmail'>,
    private readonly passwords: IPasswordHasher,
    private readonly sessions: Pick<ILoginSessionService, 'create'>,
  ) {}

  async login({ email, password }: LoginRequestDto) {
    const user = await this.users.findByEmail(email.trim().toLowerCase());
    if (!user || user.role !== 'ADMIN') {
      // Do equivalent password work for an unknown or non-admin email.
      await this.passwords.hash(password);
      throw AppError.unauthorized(RESPONSE_MESSAGES.INVALID_CREDENTIALS);
    }
    const valid = await this.passwords.verify(password, user.password);
    if (!valid || user.status !== 'ACTIVE') {
      throw AppError.unauthorized(RESPONSE_MESSAGES.INVALID_CREDENTIALS);
    }
    return this.sessions.create(user);
  }
}
