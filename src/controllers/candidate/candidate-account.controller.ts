import type { RequestHandler } from 'express';
import { HTTP_STATUS } from '../../constants/index';
import type { CandidateSummary } from '../../services/interfaces/candidate/candidate-account.service.interface';
import { sendSuccess } from '../../utils/api-response';

export class CandidateAccountController {
  readonly me: RequestHandler = (_req, res) => {
    const { id, name, role, status } = res.locals.user as CandidateSummary;
    sendSuccess(res, HTTP_STATUS.OK, 'Candidate account retrieved', {
      user: { id, name, role, status },
    });
  };
}
