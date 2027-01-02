import { Router, type RequestHandler } from 'express';
import { API_ROUTES } from '../../constants/index.js';
import type { ICandidateProfileController } from '../../controllers/interfaces/candidate/candidate-profile.controller.interface.js';
import { validate } from '../../middlewares/validate.middleware.js';
import {
  createCandidateProfileBodySchema,
  updateCandidateProfileBodySchema,
} from '../../validators/candidate/candidate-profile.validator.js';

export function createCandidateProfileRouter(
  candidateProfileController: ICandidateProfileController,
  guard: RequestHandler,
): Router {
  const router = Router();
  router.use(guard);

  router.get(API_ROUTES.CANDIDATE_PROFILE, candidateProfileController.getProfile);
  router.post(
    API_ROUTES.CANDIDATE_PROFILE,
    validate({ body: createCandidateProfileBodySchema }),
    candidateProfileController.createProfile,
  );
  router.patch(
    API_ROUTES.CANDIDATE_PROFILE,
    validate({ body: updateCandidateProfileBodySchema }),
    candidateProfileController.updateProfile,
  );

  return router;
}
