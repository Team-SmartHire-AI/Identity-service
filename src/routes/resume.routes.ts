import { Router, type RequestHandler } from 'express';
import { API_ROUTES } from '../constants/index.js';
import type { IResumeController } from '../controllers/interfaces/resume.controller.interface.js';
import { resumeUploadMiddleware } from '../middlewares/resume-upload.middleware.js';
import { validate } from '../middlewares/validate.middleware.js';
import { resumeIdParamsSchema } from '../validators/resume.validator.js';

export function createResumeRouter(
  resumeController: IResumeController,
  candidateGuard: RequestHandler,
): Router {
  const router = Router();
  router.use(candidateGuard);

  router.get(API_ROUTES.RESUME_RULES, resumeController.getRules);
  router.get('/', resumeController.listResumes);
  router.post('/', resumeUploadMiddleware, resumeController.uploadResume);
  router.put(
    API_ROUTES.RESUME_BY_ID,
    validate({ params: resumeIdParamsSchema }),
    resumeUploadMiddleware,
    resumeController.replaceResume,
  );
  router.patch(
    API_ROUTES.RESUME_ACTIVATE,
    validate({ params: resumeIdParamsSchema }),
    resumeController.activateResume,
  );
  router.get(
    API_ROUTES.RESUME_DOWNLOAD,
    validate({ params: resumeIdParamsSchema }),
    resumeController.downloadResume,
  );
  router.delete(
    API_ROUTES.RESUME_BY_ID,
    validate({ params: resumeIdParamsSchema }),
    resumeController.deleteResume,
  );

  return router;
}
