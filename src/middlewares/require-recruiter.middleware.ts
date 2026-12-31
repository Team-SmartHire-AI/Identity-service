import type { RequestHandler } from 'express';
import { RESPONSE_MESSAGES } from '../constants/index.ts';
import { AppError } from '../errors/app.error.ts';
import type { IRecruiterAuthorizationService } from '../services/interfaces/recruiter-authorization.service.interface.ts';

export function requireRecruiter(authorization: IRecruiterAuthorizationService): RequestHandler {
  return async (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    const bearer = /^Bearer ([^\s]+)$/i.exec(req.get('authorization') ?? '');
    if (!bearer) {
      throw AppError.unauthorized(RESPONSE_MESSAGES.AUTHENTICATION_REQUIRED);
    }
    res.locals.recruiter = await authorization.authorize(bearer[1]);
    next();
  };
}
