import { Router, type RequestHandler } from 'express';
import { API_ROUTES } from '../../constants/index.js';
import type { IOrganizationProfileController } from '../../controllers/interfaces/organization/organization-profile.controller.interface.js';
import { validate } from '../../middlewares/validate.middleware.js';
import {
  createOrganizationProfileBodySchema,
  updateOrganizationProfileBodySchema,
} from '../../validators/organization/organization-profile.validator.js';

export function createOrganizationProfileRouter(
  organizationProfileController: IOrganizationProfileController,
  guard: RequestHandler,
): Router {
  const router = Router();
  router.use(guard);

  router.get(API_ROUTES.ORGANIZATION_PROFILE, organizationProfileController.getProfile);
  router.post(
    API_ROUTES.ORGANIZATION_PROFILE,
    validate({ body: createOrganizationProfileBodySchema }),
    organizationProfileController.createProfile,
  );
  router.patch(
    API_ROUTES.ORGANIZATION_PROFILE,
    validate({ body: updateOrganizationProfileBodySchema }),
    organizationProfileController.updateProfile,
  );

  return router;
}
