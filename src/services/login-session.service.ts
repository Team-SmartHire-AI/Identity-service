import { logger } from '../config/logger.ts';
import { RESPONSE_MESSAGES } from '../constants/index.ts';
import type { AuthLoginResult } from '../dtos/auth.dto.ts';
import { AppError } from '../errors/app.error.ts';
import { AuthMapper } from '../mappers/auth.mapper.ts';
import type { User } from '../models/user.model.ts';
import type { IRefreshTokenRepository } from '../repositories/interfaces/refresh-token.repository.interface.ts';
import type { IUserRepository } from '../repositories/interfaces/user.repository.interface.ts';
import type { IAuthService, LogoutParams } from './interfaces/auth.service.interface.ts';
import type { ITokenService } from './interfaces/token.service.interface.ts';

export interface ILoginSessionService extends Pick<IAuthService, 'refreshToken' | 'logout'> {
  create(user: User): Promise<AuthLoginResult>;
}

export class LoginSessionService implements ILoginSessionService {
  constructor(
    private readonly userRepository: Pick<IUserRepository, 'findById'>,
    private readonly refreshTokenRepository: IRefreshTokenRepository,
    private readonly tokenService: ITokenService,
  ) {}

  public async create(user: User): Promise<AuthLoginResult> {
    const userDto = AuthMapper.toUserDto(user);
    const refreshToken = this.tokenService.signRefreshToken(
      userDto.id,
      userDto.email,
      user.tokenVersion,
      user.role === 'ADMIN' ? 'admin' : undefined,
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

    const accessToken = this.tokenService.signAccessToken(
      userDto.id,
      userDto.email,
      user.tokenVersion,
      user.role === 'ADMIN' ? sessionRecord.id : undefined,
    );
    return {
      response: {
        user: userDto,
        accessToken,
      },
      refreshToken,
      refreshTokenMaxAgeMs,
    };
  }

  public async refreshToken(rawRefreshToken: string | null): Promise<AuthLoginResult> {
    if (!rawRefreshToken) {
      throw AppError.unauthorized(RESPONSE_MESSAGES.INVALID_REFRESH_TOKEN);
    }

    const verifiedPayload = this.tokenService.verifyRefreshToken(rawRefreshToken);
    if (!verifiedPayload) {
      throw AppError.unauthorized(RESPONSE_MESSAGES.INVALID_REFRESH_TOKEN);
    }

    const tokenHash = this.tokenService.hashRefreshToken(rawRefreshToken);
    const storedToken = await this.refreshTokenRepository.findByTokenHash(tokenHash);
    const now = new Date();

    if (!storedToken || storedToken.userId !== verifiedPayload.sub) {
      throw AppError.unauthorized(RESPONSE_MESSAGES.INVALID_REFRESH_TOKEN);
    }

    // A replay compromises only the chain descended from this login.
    if (storedToken.revokedAt !== null) {
      if (storedToken.replacedByTokenHash)
        await this.refreshTokenRepository.revokeFamily(storedToken.userId, tokenHash, now);
      throw AppError.unauthorized(RESPONSE_MESSAGES.INVALID_REFRESH_TOKEN);
    }

    if (storedToken.expiresAt.getTime() <= now.getTime()) {
      throw AppError.unauthorized(RESPONSE_MESSAGES.INVALID_REFRESH_TOKEN);
    }

    const user = await this.userRepository.findById(storedToken.userId);
    if (!user) {
      throw AppError.unauthorized(RESPONSE_MESSAGES.INVALID_REFRESH_TOKEN);
    }

    if (user.status !== 'ACTIVE') {
      throw AppError.forbidden(
        user.status === 'SUSPENDED'
          ? RESPONSE_MESSAGES.ACCOUNT_SUSPENDED
          : RESPONSE_MESSAGES.ACCOUNT_INACTIVE,
      );
    }

    if (
      (verifiedPayload.scope === 'admin') !== (user.role === 'ADMIN') ||
      (user.role === 'ADMIN' && verifiedPayload.tokenVersion === undefined) ||
      (verifiedPayload.tokenVersion !== undefined &&
        verifiedPayload.tokenVersion !== user.tokenVersion)
    ) {
      throw AppError.unauthorized(RESPONSE_MESSAGES.INVALID_REFRESH_TOKEN);
    }

    const userDto = AuthMapper.toUserDto(user);
    const nextRefreshToken = this.tokenService.signRefreshToken(
      userDto.id,
      userDto.email,
      user.tokenVersion,
      user.role === 'ADMIN' ? 'admin' : undefined,
    );
    const nextTokenHash = this.tokenService.hashRefreshToken(nextRefreshToken);
    const refreshTokenMaxAgeMs = this.tokenService.getRefreshTokenMaxAgeMs();

    const rotated = await this.refreshTokenRepository.rotateToken({
      userId: user.id,
      expectedTokenVersion: user.tokenVersion,
      currentTokenHash: tokenHash,
      nextTokenHash,
      nextExpiresAt: new Date(now.getTime() + refreshTokenMaxAgeMs),
      now,
    });
    if (!rotated) {
      throw AppError.unauthorized(RESPONSE_MESSAGES.INVALID_REFRESH_TOKEN);
    }

    const accessToken = this.tokenService.signAccessToken(
      userDto.id,
      userDto.email,
      user.tokenVersion,
      user.role === 'ADMIN' ? rotated.id : undefined,
    );
    return {
      response: {
        user: userDto,
        accessToken,
      },
      refreshToken: nextRefreshToken,
      refreshTokenMaxAgeMs,
    };
  }

  public async logout(params: LogoutParams): Promise<void> {
    const now = new Date();
    const { refreshToken, accessToken, allSessions = false } = params;

    if (allSessions) {
      let userId: string | null = null;

      if (refreshToken) {
        const tokenHash = this.tokenService.hashRefreshToken(refreshToken);
        const storedToken = await this.refreshTokenRepository.findByTokenHash(tokenHash);
        if (
          storedToken &&
          !storedToken.revokedAt &&
          storedToken.expiresAt > now &&
          this.tokenService.verifyRefreshToken(refreshToken)?.sub === storedToken.userId
        ) {
          userId = storedToken.userId;
        }
      }

      if (!userId && accessToken) {
        const claims = this.tokenService.verifyAccessToken(accessToken);
        if (claims) {
          const user = await this.userRepository.findById(claims.sub);
          if (user?.status === 'ACTIVE' && user.tokenVersion === claims.tokenVersion) {
            if (user.role !== 'ADMIN') userId = user.id;
            else if (claims.sessionId) {
              const session = await this.refreshTokenRepository.findById(claims.sessionId);
              if (session?.userId === user.id && !session.revokedAt && session.expiresAt > now)
                userId = user.id;
            }
          }
        }
      }

      if (userId) {
        await this.refreshTokenRepository.revokeAllForUser(userId, now);
      }
      return;
    }

    if (refreshToken) {
      const tokenHash = this.tokenService.hashRefreshToken(refreshToken);
      await this.refreshTokenRepository.revokeByTokenHash(tokenHash, now);
    }
  }
}
