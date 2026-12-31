import { Router, type RequestHandler } from 'express';
import { API_ROUTES } from '../../constants/index.ts';
import type { IAdminCompanyController } from '../../controllers/interfaces/admin/admin-company.controller.interface.ts';
import { validate } from '../../middlewares/validate.middleware.ts';
import {
  adminCompanyIdParamsSchema,
  listAdminCompaniesQuerySchema,
  updateAdminCompanyStatusBodySchema,
} from '../../validators/admin/admin-company.validator.ts';

export function createAdminCompanyRouter(
  adminCompanyController: IAdminCompanyController,
  guard: RequestHandler,
): Router {
  const router = Router();
  router.use(guard);

  router.get(
    API_ROUTES.ADMIN_COMPANIES,
    validate({ query: listAdminCompaniesQuerySchema }),
    adminCompanyController.listCompanies,
  );

  router.get(
    API_ROUTES.ADMIN_COMPANY_BY_ID,
    validate({ params: adminCompanyIdParamsSchema }),
    adminCompanyController.getCompanyById,
  );

  router.patch(
    API_ROUTES.ADMIN_COMPANY_STATUS,
    validate({ params: adminCompanyIdParamsSchema, body: updateAdminCompanyStatusBodySchema }),
    adminCompanyController.updateCompanyStatus,
  );

  router.delete(
    API_ROUTES.ADMIN_COMPANY_BY_ID,
    validate({ params: adminCompanyIdParamsSchema }),
    adminCompanyController.deleteCompany,
  );

  return router;
}
