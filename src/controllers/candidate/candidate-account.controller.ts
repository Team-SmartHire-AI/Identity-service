import type { RequestHandler } from 'express';
import { HTTP_STATUS, RESPONSE_MESSAGES } from '../../constants/index.js';
import { AppError } from '../../errors/app.error.js';
import type { ICandidateAccountService } from '../../services/interfaces/candidate/candidate-account.service.interface.js';
import { sendSuccess } from '../../utils/api-response.js';

export class CandidateAccountController {
  constructor(private readonly accounts: ICandidateAccountService) {}

  readonly me: RequestHandler = async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    const token = /^Bearer (\S+)$/i.exec(req.get('authorization') ?? '')?.[1];
    if (!token) throw AppError.unauthorized(RESPONSE_MESSAGES.AUTHENTICATION_REQUIRED);
    const user = await this.accounts.getCurrent(token);
    sendSuccess(res, HTTP_STATUS.OK, 'Candidate account retrieved', { user });
  };
}
