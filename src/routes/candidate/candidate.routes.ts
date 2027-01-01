import { Router } from 'express';
import type { CandidateAccountController } from '../../controllers/candidate/candidate-account.controller';
import { API_ROUTES } from '../../constants/index';

export function createCandidateRouter(controller: Pick<CandidateAccountController, 'me'>) {
  const router = Router();
  router.get(API_ROUTES.CANDIDATE_ME, controller.me);
  return router;
}
