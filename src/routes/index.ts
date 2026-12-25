import { Router } from 'express';
import { API_ROUTES } from '../constants/index.js';
import type { AuthController } from '../controllers/auth.controller.js';
import { createAuthRouter } from './auth.routes.js';

export function createApiRouter(authController: AuthController): Router {
  const router = Router();

  router.use(API_ROUTES.AUTH_PREFIX, createAuthRouter(authController));

  return router;
}
