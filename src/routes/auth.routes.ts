import { Router } from 'express';
import { API_ROUTES } from '../constants/index.js';
import type { AuthController } from '../controllers/auth.controller.js';
import { validate } from '../middlewares/validate.middleware.js';
import {
  loginBodySchema,
  recruiterRegisterBodySchema,
  registerBodySchema,
} from '../validators/auth.validator.js';

export function createAuthRouter(authController: AuthController): Router {
  const router = Router();

  router.post(
    API_ROUTES.AUTH_REGISTER,
    validate({ body: registerBodySchema }),
    authController.register,
  );

  router.post(
    API_ROUTES.AUTH_RECRUITER_REGISTER,
    validate({ body: recruiterRegisterBodySchema }),
    authController.registerRecruiter,
  );

  router.post(API_ROUTES.AUTH_LOGIN, validate({ body: loginBodySchema }), authController.login);

  return router;
}
