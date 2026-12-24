import { Router } from 'express';
import { API_ROUTES } from '../constants/index.js';
import type { IAuthController } from '../controllers/interfaces/auth.controller.interface.js';
import { createAuthRouter } from './auth.routes.js';

export function createApiRouter(authController: IAuthController): Router {
  const router = Router();

  router.use(API_ROUTES.AUTH_PREFIX, createAuthRouter(authController));

  return router;
}
