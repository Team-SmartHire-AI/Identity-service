import { createAdminRouter } from './admin.routes.js';
import { createAdminProfileRouter } from './admin/admin-profile.routes.js';
import { createCandidateProfileRouter } from './candidate/candidate-profile.routes.js';
import { createOrganizationProfileRouter } from './organization/organization-profile.routes.js';
import { Router, type RequestHandler } from 'express';
import type { AppContainer } from '../container.js';
import { API_ROUTES } from '../constants/index.js';
import type { IAdminProfileController } from '../controllers/interfaces/admin/admin-profile.controller.interface.js';
import type { IAuthController } from '../controllers/interfaces/auth.controller.interface.js';
import type { ICandidateProfileController } from '../controllers/interfaces/candidate/candidate-profile.controller.interface.js';
import type { IOrganizationProfileController } from '../controllers/interfaces/organization/organization-profile.controller.interface.js';
import { createAuthRouter } from './auth.routes.js';
import { createGithubRouter } from './github.routes.js';
import { createGoogleRouter } from './google.routes.js';

export function createApiRouter(
  authController: IAuthController,
  adminGuard: RequestHandler,
  google?: AppContainer['googleController'],
  github?: AppContainer['githubController'],
  adminProfileController?: IAdminProfileController,
  organizationProfileController?: IOrganizationProfileController,
  recruiterGuard?: RequestHandler,
  candidateProfileController?: ICandidateProfileController,
  candidateGuard?: RequestHandler,
): Router {
  const router = Router();

  router.use(API_ROUTES.AUTH_PREFIX, createAuthRouter(authController));
  router.use(API_ROUTES.ADMIN_PREFIX, createAdminRouter(authController, adminGuard));
  if (adminProfileController) {
    router.use(
      API_ROUTES.ADMIN_PREFIX,
      createAdminProfileRouter(adminProfileController, adminGuard),
    );
  }
  if (organizationProfileController && recruiterGuard) {
    router.use(
      API_ROUTES.ORGANIZATION_PREFIX,
      createOrganizationProfileRouter(organizationProfileController, recruiterGuard),
    );
  }
  if (candidateProfileController && candidateGuard) {
    router.use(
      API_ROUTES.CANDIDATE_PREFIX,
      createCandidateProfileRouter(candidateProfileController, candidateGuard),
    );
  }
  router.use(API_ROUTES.AUTH_PREFIX, createGoogleRouter(google));
  router.use(API_ROUTES.AUTH_PREFIX, createGithubRouter(github));

  return router;
}
