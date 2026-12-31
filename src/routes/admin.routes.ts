import { rateLimit } from 'express-rate-limit';
import { createHash } from 'node:crypto';
import { Router, type RequestHandler } from 'express';
import { API_ROUTES, HTTP_STATUS, RESPONSE_MESSAGES } from '../constants/index.ts';
import type { IAuthController } from '../controllers/interfaces/auth.controller.interface.ts';
import { validate } from '../middlewares/validate.middleware.ts';
import { loginBodySchema } from '../validators/auth.validator.ts';
import { sendSuccess } from '../utils/api-response.ts';

export const ADMIN_LOGIN_LIMITS = { windowMs: 15 * 60_000, ip: 30, account: 10 } as const;

export function createAdminRouter(
  authController: Pick<IAuthController, 'loginAdmin'>,
  guard: RequestHandler,
) {
  const router = Router();
  const options = {
    windowMs: ADMIN_LOGIN_LIMITS.windowMs,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    skipSuccessfulRequests: true,
    message: { success: false, message: 'Too many login attempts. Try again later.' },
  } as const;
  router.post(
    API_ROUTES.AUTH_LOGIN,
    rateLimit({ ...options, limit: ADMIN_LOGIN_LIMITS.ip }),
    validate({ body: loginBodySchema }),
    rateLimit({
      ...options,
      limit: ADMIN_LOGIN_LIMITS.account,
      keyGenerator: (req) =>
        createHash('sha256').update(req.body.email.trim().toLowerCase()).digest('hex'),
    }),
    authController.loginAdmin,
  );

  router.use(guard);
  router.get(API_ROUTES.ADMIN_ME, (_req, res) => {
    sendSuccess(res, HTTP_STATUS.OK, RESPONSE_MESSAGES.ADMIN_ME, { user: res.locals.admin });
  });
  return router;
}
