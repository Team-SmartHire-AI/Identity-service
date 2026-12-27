import type { User } from '../models/user.model.js';
import type { AuthLoginResult } from '../dtos/auth.dto.js';
import type { IRefreshTokenRepository } from '../repositories/interfaces/refresh-token.repository.interface.js';
import type { ITokenService } from './interfaces/token.service.interface.js';
import { AuthMapper } from '../mappers/auth.mapper.js';
import { AppError } from '../errors/app.error.js';
import { RESPONSE_MESSAGES } from '../constants/index.js';
import { logger } from '../config/logger.js';

export interface ILoginSessionService {
  create(user: User): Promise<AuthLoginResult>;
}

export class LoginSessionService implements ILoginSessionService {
  constructor(
    private readonly refreshTokenRepository: IRefreshTokenRepository,
    private readonly tokenService: ITokenService,
  ) {}
  async create(user: User): Promise<AuthLoginResult> {
    const userDto = AuthMapper.toUserDto(user);
    const accessToken = this.tokenService.signAccessToken(
      userDto.id,
      userDto.email,
      user.tokenVersion,
    );
    const refreshToken = this.tokenService.signRefreshToken(
      userDto.id,
      userDto.email,
      user.tokenVersion,
    );
    const refreshTokenMaxAgeMs = this.tokenService.getRefreshTokenMaxAgeMs();
    const now = new Date();

    const sessionRecord = await this.refreshTokenRepository.createLoginSession({
      userId: user.id,
      expectedPasswordHash: user.password,
      expectedTokenVersion: user.tokenVersion,
      tokenHash: this.tokenService.hashRefreshToken(refreshToken),
      expiresAt: new Date(now.getTime() + refreshTokenMaxAgeMs),
      now,
    });

    if (!sessionRecord) {
      throw AppError.unauthorized(RESPONSE_MESSAGES.INVALID_CREDENTIALS);
    }

    try {
      await this.refreshTokenRepository.deleteExpired(now);
    } catch (err) {
      logger.warn({ err }, 'Failed to clean up expired refresh token records');
    }

    return {
      response: {
        user: userDto,
        accessToken,
      },
      refreshToken,
      refreshTokenMaxAgeMs,
    };
  }
}
