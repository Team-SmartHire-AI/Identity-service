import { Router, type RequestHandler } from 'express';
import { API_ROUTES, HTTP_STATUS, RESPONSE_MESSAGES } from '../constants/index.js';
import type { IAuthController } from '../controllers/interfaces/auth.controller.interface.js';
import { validate } from '../middlewares/validate.middleware.js';
import { loginBodySchema } from '../validators/auth.validator.js';
import { sendSuccess } from '../utils/api-response.js';

export function createAdminRouter(
  authController: Pick<IAuthController, 'loginAdmin'>,
  guard: RequestHandler,
) {
  const router = Router();
  router.post(
    API_ROUTES.AUTH_LOGIN,
    validate({ body: loginBodySchema }),
    authController.loginAdmin,
  );

  router.use(guard);
  router.get(API_ROUTES.ADMIN_ME, (_req, res) => {
    sendSuccess(res, HTTP_STATUS.OK, RESPONSE_MESSAGES.ADMIN_ME, { user: res.locals.admin });
  });
  return router;
}
