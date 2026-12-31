import { createAdminRouter } from './admin.routes.ts';
import { createAdminCompanyRouter } from './admin/admin-company.routes.ts';
import { createAdminProfileRouter } from './admin/admin-profile.routes.ts';
import { createOrganizationProfileRouter } from './organization/organization-profile.routes.ts';
import { Router, type RequestHandler } from 'express';
import type { AppContainer } from '../container.ts';
import { API_ROUTES } from '../constants/index.ts';
import type { IAdminCompanyController } from '../controllers/interfaces/admin/admin-company.controller.interface.ts';
import type { IAdminProfileController } from '../controllers/interfaces/admin/admin-profile.controller.interface.ts';
import type { IAuthController } from '../controllers/interfaces/auth.controller.interface.ts';
import type { IOrganizationProfileController } from '../controllers/interfaces/organization/organization-profile.controller.interface.ts';
import { createAuthRouter } from './auth.routes.ts';
import { createGithubRouter } from './github.routes.ts';
import { createGoogleRouter } from './google.routes.ts';

export function createApiRouter(
  authController: IAuthController,
  adminGuard: RequestHandler,
  google?: AppContainer['googleController'],
  github?: AppContainer['githubController'],
  adminProfileController?: IAdminProfileController,
  adminCompanyController?: IAdminCompanyController,
  organizationProfileController?: IOrganizationProfileController,
  recruiterGuard?: RequestHandler,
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
  if (adminCompanyController) {
    router.use(
      API_ROUTES.ADMIN_PREFIX,
      createAdminCompanyRouter(adminCompanyController, adminGuard),
    );
  }
  if (organizationProfileController && recruiterGuard) {
    router.use(
      API_ROUTES.ORGANIZATION_PREFIX,
      createOrganizationProfileRouter(organizationProfileController, recruiterGuard),
    );
  }
  router.use(API_ROUTES.AUTH_PREFIX, createGoogleRouter(google));
  router.use(API_ROUTES.AUTH_PREFIX, createGithubRouter(github));

  return router;
}
