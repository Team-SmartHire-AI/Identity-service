import type { AuthUserDto } from '../dtos/auth.dto.ts';
import { z } from 'zod';
import { RESPONSE_MESSAGES } from '../constants/index.ts';
import { AppError } from '../errors/app.error.ts';
import { AuthMapper } from '../mappers/auth.mapper.ts';
import type { IRefreshTokenRepository } from '../repositories/interfaces/refresh-token.repository.interface.ts';
import type { IUserRepository } from '../repositories/interfaces/user.repository.interface.ts';
import type { ITokenService } from '../services/interfaces/token.service.interface.ts';

export interface IAdminAuthorizationService {
  authorize(token: string): Promise<AuthUserDto>;
}

export class AdminAuthorizationService implements IAdminAuthorizationService {
  constructor(
    private readonly tokens: Pick<ITokenService, 'verifyAccessToken'>,
    private readonly users: Pick<IUserRepository, 'findById'>,
    private readonly sessions: Pick<IRefreshTokenRepository, 'findById'>,
  ) {}

  async authorize(token: string) {
    const claims = this.tokens.verifyAccessToken(token);
    if (!claims || !z.uuid().safeParse(claims.sub).success)
      throw AppError.unauthorized(RESPONSE_MESSAGES.AUTHENTICATION_REQUIRED);
    const user = await this.users.findById(claims.sub);
    if (!user || user.tokenVersion !== claims.tokenVersion)
      throw AppError.unauthorized(RESPONSE_MESSAGES.SESSION_EXPIRED);
    if (user.role !== 'ADMIN' || user.status !== 'ACTIVE')
      throw AppError.forbidden(RESPONSE_MESSAGES.ADMIN_REQUIRED);

    // Bind admin access to the current refresh record so rotation and logout take effect immediately.
    const sessionId = z.uuid().safeParse(claims.sessionId);
    if (!sessionId.success) throw AppError.unauthorized(RESPONSE_MESSAGES.ADMIN_SESSION_REQUIRED);
    const session = await this.sessions.findById(sessionId.data);
    if (
      !session ||
      session.userId !== user.id ||
      session.revokedAt ||
      session.expiresAt.getTime() <= Date.now()
    )
      throw AppError.unauthorized(RESPONSE_MESSAGES.SESSION_EXPIRED);
    return AuthMapper.toUserDto(user);
  }
}
