import { logger } from '../config/logger.js';
import { RESPONSE_MESSAGES } from '../constants/index.js';
import type {
  AuthLoginResult,
  LoginRequestDto,
  RegisterRequestDto,
  RegisterResponseDto,
} from '../dtos/auth.dto.js';
import { AppError } from '../errors/app.error.js';
import { AuthMapper } from '../mappers/auth.mapper.js';
import type { IUserRepository } from '../repositories/interfaces/user.repository.interface.js';
import type { IAuthEventPublisher } from './interfaces/auth-event-publisher.interface.js';
import type { IAuthService } from './interfaces/auth.service.interface.js';
import type { IPasswordHasher } from './interfaces/password-hasher.interface.js';
import type { ITokenService } from './interfaces/token.service.interface.js';

export class AuthService implements IAuthService {
  constructor(
    private readonly userRepository: IUserRepository,
    private readonly passwordHasher: IPasswordHasher,
    private readonly tokenService: ITokenService,
    private readonly authEventPublisher?: IAuthEventPublisher,
  ) {}

  public async register(input: RegisterRequestDto): Promise<RegisterResponseDto> {
    const normalizedEmail = input.email.trim().toLowerCase();
    const existingUser = await this.userRepository.findByEmail(normalizedEmail);

    if (existingUser) {
      throw AppError.conflict(RESPONSE_MESSAGES.EMAIL_ALREADY_EXISTS);
    }

    const hashedPassword = await this.passwordHasher.hash(input.password);
    const createdUser = await this.userRepository.createUser({
      name: input.fullName.trim(),
      email: normalizedEmail,
      password: hashedPassword,
    });

    const userDto = AuthMapper.toUserDto(createdUser);

    if (this.authEventPublisher) {
      try {
        await this.authEventPublisher.publishUserRegistered(userDto);
      } catch (err) {
        logger.warn({ err, userId: userDto.id }, 'Failed to publish user.registered domain event');
      }
    }

    return { user: userDto };
  }

  public async login(input: LoginRequestDto): Promise<AuthLoginResult> {
    const normalizedEmail = input.email.trim().toLowerCase();
    const user = await this.userRepository.findByEmail(normalizedEmail);

    if (!user) {
      throw AppError.unauthorized(RESPONSE_MESSAGES.INVALID_CREDENTIALS);
    }

    const passwordMatches = await this.passwordHasher.verify(input.password, user.password);
    if (!passwordMatches) {
      throw AppError.unauthorized(RESPONSE_MESSAGES.INVALID_CREDENTIALS);
    }

    if (user.status === 'SUSPENDED') {
      throw AppError.forbidden(RESPONSE_MESSAGES.ACCOUNT_SUSPENDED);
    }

    const userDto = AuthMapper.toUserDto(user);
    const accessToken = this.tokenService.signAccessToken(userDto.id, userDto.email);
    const refreshToken = this.tokenService.signRefreshToken(userDto.id, userDto.email);

    return {
      response: {
        user: userDto,
        accessToken,
      },
      refreshToken,
      refreshTokenMaxAgeMs: this.tokenService.getRefreshTokenMaxAgeMs(),
    };
  }
}
