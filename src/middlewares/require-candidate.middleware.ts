import type { RequestHandler } from 'express';
import { RESPONSE_MESSAGES } from '../constants/index.js';
import { AppError } from '../errors/app.error.js';
import type { ICandidateAuthorizationService } from '../services/interfaces/candidate-authorization.service.interface.js';

export function requireCandidate(authorization: ICandidateAuthorizationService): RequestHandler {
  return async (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    const bearer = /^Bearer ([^\s]+)$/i.exec(req.get('authorization') ?? '');
    if (!bearer) {
      throw AppError.unauthorized(RESPONSE_MESSAGES.AUTHENTICATION_REQUIRED);
    }
    const candidate = await authorization.authorize(bearer[1]);
    res.locals.candidate = candidate;
    res.locals.user = candidate;
    next();
  };
}
