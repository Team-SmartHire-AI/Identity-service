import type { Request, Response } from 'express';
import { HTTP_STATUS, RESPONSE_MESSAGES } from '../../constants/index.ts';
import type {
  ListAdminCompaniesQueryDto,
  UpdateAdminCompanyStatusDto,
} from '../../dtos/admin/admin-company.dto.ts';
import type { IAdminCompanyService } from '../../services/interfaces/admin/admin-company.service.interface.ts';
import { sendSuccess } from '../../utils/api-response.ts';
import type { IAdminCompanyController } from '../interfaces/admin/admin-company.controller.interface.ts';

export class AdminCompanyController implements IAdminCompanyController {
  constructor(private readonly adminCompanyService: IAdminCompanyService) {}

  public readonly listCompanies = async (_req: Request, res: Response): Promise<void> => {
    const query = (res.locals['validatedQuery'] as ListAdminCompaniesQueryDto | undefined) ?? {};
    const result = await this.adminCompanyService.listCompanies(query);
    sendSuccess(res, HTTP_STATUS.OK, RESPONSE_MESSAGES.ADMIN_COMPANIES_RETRIEVED, result);
  };

  public readonly getCompanyById = async (req: Request, res: Response): Promise<void> => {
    const { companyId } = req.params as { companyId: string };
    const company = await this.adminCompanyService.getCompanyById(companyId);
    sendSuccess(res, HTTP_STATUS.OK, RESPONSE_MESSAGES.ADMIN_COMPANY_RETRIEVED, { company });
  };

  public readonly updateCompanyStatus = async (req: Request, res: Response): Promise<void> => {
    const { companyId } = req.params as { companyId: string };
    const company = await this.adminCompanyService.updateCompanyStatus(
      companyId,
      req.body as UpdateAdminCompanyStatusDto,
    );
    sendSuccess(res, HTTP_STATUS.OK, RESPONSE_MESSAGES.ADMIN_COMPANY_STATUS_UPDATED, {
      company,
    });
  };

  public readonly deleteCompany = async (req: Request, res: Response): Promise<void> => {
    const { companyId } = req.params as { companyId: string };
    await this.adminCompanyService.deleteCompany(companyId);
    sendSuccess(res, HTTP_STATUS.OK, RESPONSE_MESSAGES.ADMIN_COMPANY_DELETED, null);
  };
}
