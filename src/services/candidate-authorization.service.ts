import { z } from 'zod';
import { RESPONSE_MESSAGES } from '../constants/index.js';
import type { AuthUserDto } from '../dtos/auth.dto.js';
import { AppError } from '../errors/app.error.js';
import { AuthMapper } from '../mappers/auth.mapper.js';
import type { IRefreshTokenRepository } from '../repositories/interfaces/refresh-token.repository.interface.js';
import type { IUserRepository } from '../repositories/interfaces/user.repository.interface.js';
import type { ICandidateAuthorizationService } from './interfaces/candidate-authorization.service.interface.js';
import type { ITokenService } from './interfaces/token.service.interface.js';

export class CandidateAuthorizationService implements ICandidateAuthorizationService {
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

    if (user.role !== 'CANDIDATE' || user.status !== 'ACTIVE') {
      throw AppError.forbidden(RESPONSE_MESSAGES.CANDIDATE_REQUIRED);
    }

    if (claims.sessionId !== undefined) {
      const sessionId = z.uuid().safeParse(claims.sessionId);
      if (!sessionId.success) {
        throw AppError.unauthorized(RESPONSE_MESSAGES.CANDIDATE_SESSION_REQUIRED);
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
