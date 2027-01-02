import { Router, type RequestHandler, type Response } from 'express';
import { rateLimit } from 'express-rate-limit';
import { API_ROUTES, RESPONSE_MESSAGES, RESUME_UPLOAD_LIMITS } from '../constants/index';
import type { IResumeController } from '../controllers/interfaces/resume.controller.interface';
import type { CandidateSummary } from '../services/interfaces/candidate/candidate-account.service.interface';
import { resumeUploadMiddleware } from '../middlewares/resume-upload.middleware';
import { validate } from '../middlewares/validate.middleware';
import { resumeIdParamsSchema } from '../validators/resume.validator';

function getCandidateRateLimitKey(res: Response): string {
  const user = res.locals.user as CandidateSummary | undefined;
  return user?.id ? `candidate:${user.id}` : 'candidate:unknown';
}

export function createResumeRouter(
  resumeController: IResumeController,
  candidateGuard: RequestHandler,
): Router {
  const router = Router();
  router.use(candidateGuard);

  const sharedLimitOptions = {
    windowMs: RESUME_UPLOAD_LIMITS.WINDOW_MS,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: {
      success: false,
      message: RESPONSE_MESSAGES.RESUME_UPLOAD_RATE_LIMITED,
    },
  } as const;

  const uploadIpRateLimiter = rateLimit({
    ...sharedLimitOptions,
    limit: RESUME_UPLOAD_LIMITS.PER_IP,
  });

  const uploadCandidateRateLimiter = rateLimit({
    ...sharedLimitOptions,
    limit: RESUME_UPLOAD_LIMITS.PER_CANDIDATE,
    keyGenerator: (_req, res) => getCandidateRateLimitKey(res),
  });

  router.get(API_ROUTES.RESUME_RULES, resumeController.getRules);
  router.get('/', resumeController.listResumes);
  router.post(
    '/',
    uploadIpRateLimiter,
    uploadCandidateRateLimiter,
    resumeUploadMiddleware,
    resumeController.uploadResume,
  );
  router.put(
    API_ROUTES.RESUME_BY_ID,
    uploadIpRateLimiter,
    uploadCandidateRateLimiter,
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
