import { createAdminRouter } from './admin.routes.js';
import { Router, type RequestHandler } from 'express';
import type { AppContainer } from '../container.js';
import { API_ROUTES } from '../constants/index.js';
import type { IAuthController } from '../controllers/interfaces/auth.controller.interface.js';
import { createAuthRouter } from './auth.routes.js';
import { createGithubRouter } from './github.routes.js';
import { createGoogleRouter } from './google.routes.js';

export function createApiRouter(
  authController: IAuthController,
  adminGuard: RequestHandler,
  google?: AppContainer['googleController'],
  github?: AppContainer['githubController'],
): Router {
  const router = Router();

  router.use(API_ROUTES.AUTH_PREFIX, createAuthRouter(authController));
  router.use(API_ROUTES.ADMIN_PREFIX, createAdminRouter(authController, adminGuard));
  router.use(API_ROUTES.AUTH_PREFIX, createGoogleRouter(google));
  router.use(API_ROUTES.AUTH_PREFIX, createGithubRouter(github));

  return router;
}
