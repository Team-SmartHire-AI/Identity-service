import type { RequestHandler } from 'express';
import { z } from 'zod';
import { RESPONSE_MESSAGES } from '../constants/index';
import { AppError } from '../errors/app.error';
import { AuthMapper } from '../mappers/auth.mapper';
import type { IUserRepository } from '../repositories/interfaces/user.repository.interface';
import type { ITokenService } from '../services/interfaces/token.service.interface';

export function requireCandidate(
  tokens: Pick<ITokenService, 'verifyAccessToken'>,
  users: Pick<IUserRepository, 'findById'>,
): RequestHandler {
  return async (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    const bearer = /^Bearer ([^\s]+)$/i.exec(req.get('authorization') ?? '');
    if (!bearer) {
      throw AppError.unauthorized(RESPONSE_MESSAGES.AUTHENTICATION_REQUIRED);
    }

    const claims = tokens.verifyAccessToken(bearer[1]);
    if (!claims || !z.uuid().safeParse(claims.sub).success) {
      throw AppError.unauthorized(RESPONSE_MESSAGES.AUTHENTICATION_REQUIRED);
    }

    const user = await users.findById(claims.sub);
    if (!user || user.tokenVersion !== claims.tokenVersion) {
      throw AppError.unauthorized(RESPONSE_MESSAGES.SESSION_EXPIRED);
    }

    if (user.role !== 'CANDIDATE' || user.status !== 'ACTIVE') {
      throw AppError.forbidden(RESPONSE_MESSAGES.CANDIDATE_REQUIRED);
    }

    res.locals.user = AuthMapper.toUserDto(user);
    next();
  };
}
