import { Router } from 'express';
import { API_ROUTES } from '../constants/index.js';
import type { IAuthController } from '../controllers/interfaces/auth.controller.interface.js';
import { validate } from '../middlewares/validate.middleware.js';
import {
  forgotPasswordBodySchema,
  loginBodySchema,
  logoutBodySchema,
  recruiterRegisterBodySchema,
  registerBodySchema,
  resendOtpBodySchema,
  resetPasswordBodySchema,
  verifyOtpBodySchema,
} from '../validators/auth.validator.js';

export function createAuthRouter(authController: IAuthController): Router {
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

  router.get(API_ROUTES.AUTH_ME, authController.me);

  router.post(API_ROUTES.AUTH_REFRESH, authController.refresh);

  router.post(API_ROUTES.AUTH_LOGOUT, validate({ body: logoutBodySchema }), authController.logout);

  router.post(
    API_ROUTES.AUTH_VERIFY_OTP,
    validate({ body: verifyOtpBodySchema }),
    authController.verifyOtp,
  );

  router.post(
    API_ROUTES.AUTH_RESEND_OTP,
    validate({ body: resendOtpBodySchema }),
    authController.resendOtp,
  );

  router.post(
    API_ROUTES.AUTH_FORGOT_PASSWORD,
    validate({ body: forgotPasswordBodySchema }),
    authController.forgotPassword,
  );

  router.post(
    API_ROUTES.AUTH_RESET_PASSWORD,
    validate({ body: resetPasswordBodySchema }),
    authController.resetPassword,
  );

  return router;
}
