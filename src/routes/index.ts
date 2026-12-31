import { createCandidateRouter } from './candidate/candidate.routes.js';
import { createAdminRouter } from './admin.routes.js';
import { createAdminProfileRouter } from './admin/admin-profile.routes.js';
import { Router, type RequestHandler } from 'express';
import type { AppContainer } from '../container.js';
import { API_ROUTES } from '../constants/index.js';
import type { IAdminProfileController } from '../controllers/interfaces/admin/admin-profile.controller.interface.js';
import type { IAuthController } from '../controllers/interfaces/auth.controller.interface.js';
import { createAuthRouter } from './auth.routes.js';
import { createGithubRouter } from './github.routes.js';
import { createGoogleRouter } from './google.routes.js';

export function createApiRouter(
  authController: IAuthController,
  adminGuard: RequestHandler,
  candidateAccountController: AppContainer['candidateAccountController'],
  google?: AppContainer['googleController'],
  github?: AppContainer['githubController'],
  adminProfileController?: IAdminProfileController,
): Router {
  const router = Router();

  router.use(API_ROUTES.AUTH_PREFIX, createAuthRouter(authController));
  router.use(createCandidateRouter(candidateAccountController));
  router.use(API_ROUTES.ADMIN_PREFIX, createAdminRouter(authController, adminGuard));
  if (adminProfileController) {
    router.use(
      API_ROUTES.ADMIN_PREFIX,
      createAdminProfileRouter(adminProfileController, adminGuard),
    );
  }
  router.use(API_ROUTES.AUTH_PREFIX, createGoogleRouter(google));
  router.use(API_ROUTES.AUTH_PREFIX, createGithubRouter(github));

  return router;
}
