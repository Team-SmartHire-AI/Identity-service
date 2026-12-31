import type {
  AdminCompaniesListResponseDto,
  AdminCompanyDto,
  ListAdminCompaniesQueryDto,
  UpdateAdminCompanyStatusDto,
} from '../../../dtos/admin/admin-company.dto.ts';

export interface IAdminCompanyService {
  listCompanies(query?: ListAdminCompaniesQueryDto): Promise<AdminCompaniesListResponseDto>;
  getCompanyById(companyId: string): Promise<AdminCompanyDto>;
  updateCompanyStatus(
    companyId: string,
    input: UpdateAdminCompanyStatusDto,
  ): Promise<AdminCompanyDto>;
  deleteCompany(companyId: string): Promise<void>;
}
