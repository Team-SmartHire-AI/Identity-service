import { z } from 'zod';
import { RESPONSE_MESSAGES } from '../constants/index.js';
import { AppError } from '../errors/app.error.js';
import type { User } from '../models/user.model.js';
import type { IUserRepository } from '../repositories/interfaces/user.repository.interface.js';
import type { IAdminAuthorizationService } from './admin-authorization.service.js';
import type { ITokenService } from './interfaces/token.service.interface.js';

export type CurrentUserLookup = (token: string) => Promise<Pick<User, 'id' | 'role' | 'status'>>;

export function createCurrentUserLookup(
  tokens: Pick<ITokenService, 'verifyAccessToken'>,
  users: Pick<IUserRepository, 'findById'>,
  admin: IAdminAuthorizationService,
): CurrentUserLookup {
  return async (token) => {
    const claims = tokens.verifyAccessToken(token);
    if (!claims || !z.uuid().safeParse(claims.sub).success) {
      throw AppError.unauthorized(RESPONSE_MESSAGES.AUTHENTICATION_REQUIRED);
    }
    const user = await users.findById(claims.sub);
    if (!user || user.tokenVersion !== claims.tokenVersion) {
      throw AppError.unauthorized(RESPONSE_MESSAGES.SESSION_EXPIRED);
    }
    if (user.status !== 'ACTIVE') throw AppError.forbidden('Active account required');
    if (user.role === 'ADMIN') await admin.authorize(token);
    return { id: user.id, role: user.role, status: user.status };
  };
}
