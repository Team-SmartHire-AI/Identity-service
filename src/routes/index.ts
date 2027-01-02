import { createCandidateRouter } from './candidate/candidate.routes';
import { createAdminRouter } from './admin.routes';
import { createAdminCompanyRouter } from './admin/admin-company.routes';
import { createCandidateProfileRouter } from './candidate/candidate-profile.routes';
import { createAdminProfileRouter } from './admin/admin-profile.routes';
import { createOrganizationProfileRouter } from './organization/organization-profile.routes';
import { Router, type RequestHandler } from 'express';
import type { AppContainer } from '../container';
import { API_ROUTES } from '../constants/index';
import type { IAdminCompanyController } from '../controllers/interfaces/admin/admin-company.controller.interface';
import type { IAdminProfileController } from '../controllers/interfaces/admin/admin-profile.controller.interface';
import type { IAuthController } from '../controllers/interfaces/auth.controller.interface';
import type { ICandidateProfileController } from '../controllers/interfaces/candidate/candidate-profile.controller.interface';
import type { IOrganizationProfileController } from '../controllers/interfaces/organization/organization-profile.controller.interface';
import type { IResumeController } from '../controllers/interfaces/resume.controller.interface';
import { createAuthRouter } from './auth.routes';
import { createGithubRouter } from './github.routes';
import { createGoogleRouter } from './google.routes';
import { createResumeRouter } from './resume.routes';

export function createApiRouter(
  authController: IAuthController,
  adminGuard: RequestHandler,
  candidateAccountController: AppContainer['candidateAccountController'],
  candidateGuard: RequestHandler,
  google?: AppContainer['googleController'],
  github?: AppContainer['githubController'],
  adminProfileController?: IAdminProfileController,
  adminCompanyController?: IAdminCompanyController,
  organizationProfileController?: IOrganizationProfileController,
  recruiterGuard?: RequestHandler,
  candidateProfileController?: ICandidateProfileController,
  resumeController?: IResumeController,
): Router {
  const router = Router();

  router.use(API_ROUTES.AUTH_PREFIX, createAuthRouter(authController));
  router.use(
    API_ROUTES.CANDIDATE_PREFIX,
    candidateGuard,
    createCandidateRouter(candidateAccountController),
  );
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
  if (candidateProfileController && candidateGuard) {
    router.use(
      API_ROUTES.CANDIDATE_PREFIX,
      createCandidateProfileRouter(candidateProfileController, candidateGuard),
    );
  }
  router.use(API_ROUTES.AUTH_PREFIX, createGoogleRouter(google));
  router.use(API_ROUTES.AUTH_PREFIX, createGithubRouter(github));

  if (resumeController) {
    router.use(API_ROUTES.RESUMES_PREFIX, createResumeRouter(resumeController, candidateGuard));
  }

  return router;
}
