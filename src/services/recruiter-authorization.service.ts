import { z } from 'zod';
import { RESPONSE_MESSAGES } from '../constants/index.ts';
import type { AuthUserDto } from '../dtos/auth.dto.ts';
import { AppError } from '../errors/app.error.ts';
import { AuthMapper } from '../mappers/auth.mapper.ts';
import type { IRefreshTokenRepository } from '../repositories/interfaces/refresh-token.repository.interface.ts';
import type { IUserRepository } from '../repositories/interfaces/user.repository.interface.ts';
import type { IRecruiterAuthorizationService } from './interfaces/recruiter-authorization.service.interface.ts';
import type { ITokenService } from './interfaces/token.service.interface.ts';

export class RecruiterAuthorizationService implements IRecruiterAuthorizationService {
  constructor(
    private readonly tokens: Pick<ITokenService, 'verifyAccessToken'>,
    private readonly users: Pick<IUserRepository, 'findById'>,
    private readonly sessions: Pick<IRefreshTokenRepository, 'findById'>,
  ) {}

  async authorize(token: string): Promise<AuthUserDto> {
    const claims = this.tokens.verifyAccessToken(token);
    if (!claims || !z.uuid().safeParse(claims.sub).success) {
      throw AppError.unauthorized(RESPONSE_MESSAGES.AUTHENTICATION_REQUIRED);
    }

    const user = await this.users.findById(claims.sub);
    if (!user || user.tokenVersion !== claims.tokenVersion) {
      throw AppError.unauthorized(RESPONSE_MESSAGES.SESSION_EXPIRED);
    }

    if (user.role !== 'RECRUITER' || user.status !== 'ACTIVE') {
      throw AppError.forbidden(RESPONSE_MESSAGES.RECRUITER_REQUIRED);
    }

    if (claims.sessionId !== undefined) {
      const sessionId = z.uuid().safeParse(claims.sessionId);
      if (!sessionId.success) {
        throw AppError.unauthorized(RESPONSE_MESSAGES.RECRUITER_SESSION_REQUIRED);
      }

      const session = await this.sessions.findById(sessionId.data);
      if (
        !session ||
        session.userId !== user.id ||
        session.revokedAt ||
        session.expiresAt.getTime() <= Date.now()
      ) {
        throw AppError.unauthorized(RESPONSE_MESSAGES.SESSION_EXPIRED);
      }
    }

    return AuthMapper.toUserDto(user);
  }
}
