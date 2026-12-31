import type { RequestHandler } from 'express';
import { RESPONSE_MESSAGES } from '../constants/index.ts';
import { AppError } from '../errors/app.error.ts';
import type { IAdminAuthorizationService } from '../services/admin-authorization.service.ts';

export function requireAdmin(authorization: IAdminAuthorizationService): RequestHandler {
  return async (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    const bearer = /^Bearer ([^\s]+)$/i.exec(req.get('authorization') ?? '');
    if (!bearer) throw AppError.unauthorized(RESPONSE_MESSAGES.AUTHENTICATION_REQUIRED);
    res.locals.admin = await authorization.authorize(bearer[1]);
    next();
  };
}
