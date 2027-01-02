import type { RequestHandler } from 'express';
import { RESPONSE_MESSAGES } from '../constants/index';
import { AppError } from '../errors/app.error';
import type { ICandidateAccountService } from '../services/interfaces/candidate/candidate-account.service.interface';

export function requireCandidate(accounts: ICandidateAccountService): RequestHandler {
  return async (req, res, next) => {
    res.set('Cache-Control', 'private, no-store');
    const token = /^Bearer (\S+)$/i.exec(req.get('authorization') ?? '')?.[1];
    if (!token) throw AppError.unauthorized(RESPONSE_MESSAGES.AUTHENTICATION_REQUIRED);
    res.locals.user = await accounts.getCurrent(token);
    next();
  };
}
