import { Router } from 'express';
import type { CandidateAccountController } from '../../controllers/candidate/candidate-account.controller.js';

export const CANDIDATE_ME = '/candidate/me';

export function createCandidateRouter(controller: Pick<CandidateAccountController, 'me'>) {
  const router = Router();
  router.get(CANDIDATE_ME, controller.me);
  return router;
}
