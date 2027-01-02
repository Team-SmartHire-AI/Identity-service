import { Router, type RequestHandler } from 'express';
import { API_ROUTES } from '../../constants/index.js';
import type { ICandidateProfileController } from '../../controllers/interfaces/candidate/candidate-profile.controller.interface.js';
import { validate } from '../../middlewares/validate.middleware.js';
import {
  createCandidateEducationBodySchema,
  createCandidateExperienceBodySchema,
  createCandidateProfileBodySchema,
  educationIdParamsSchema,
  experienceIdParamsSchema,
  updateCandidateEducationBodySchema,
  updateCandidateExperienceBodySchema,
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

  router.post(
    API_ROUTES.CANDIDATE_EXPERIENCES,
    validate({ body: createCandidateExperienceBodySchema }),
    candidateProfileController.addExperience,
  );
  router.patch(
    API_ROUTES.CANDIDATE_EXPERIENCE_BY_ID,
    validate({ params: experienceIdParamsSchema, body: updateCandidateExperienceBodySchema }),
    candidateProfileController.updateExperience,
  );
  router.delete(
    API_ROUTES.CANDIDATE_EXPERIENCE_BY_ID,
    validate({ params: experienceIdParamsSchema }),
    candidateProfileController.deleteExperience,
  );

  router.post(
    API_ROUTES.CANDIDATE_EDUCATIONS,
    validate({ body: createCandidateEducationBodySchema }),
    candidateProfileController.addEducation,
  );
  router.patch(
    API_ROUTES.CANDIDATE_EDUCATION_BY_ID,
    validate({ params: educationIdParamsSchema, body: updateCandidateEducationBodySchema }),
    candidateProfileController.updateEducation,
  );
  router.delete(
    API_ROUTES.CANDIDATE_EDUCATION_BY_ID,
    validate({ params: educationIdParamsSchema }),
    candidateProfileController.deleteEducation,
  );

  return router;
}
