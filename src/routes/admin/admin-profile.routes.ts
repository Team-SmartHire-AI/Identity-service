import { Router, type RequestHandler } from 'express';
import { API_ROUTES } from '../../constants/index.ts';
import type { IAdminProfileController } from '../../controllers/interfaces/admin/admin-profile.controller.interface.ts';
import { validate } from '../../middlewares/validate.middleware.ts';
import { updateAdminProfileBodySchema } from '../../validators/admin/admin-profile.validator.ts';

export function createAdminProfileRouter(
  adminProfileController: IAdminProfileController,
  guard: RequestHandler,
): Router {
  const router = Router();
  router.use(guard);

  router.get(API_ROUTES.ADMIN_PROFILE, adminProfileController.getProfile);
  router.patch(
    API_ROUTES.ADMIN_PROFILE,
    validate({ body: updateAdminProfileBodySchema }),
    adminProfileController.updateProfile,
  );

  return router;
}
