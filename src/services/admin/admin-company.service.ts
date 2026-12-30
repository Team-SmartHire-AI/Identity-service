import { RESPONSE_MESSAGES } from '../../constants/index.js';
import type {
  AdminCompaniesListResponseDto,
  AdminCompanyDto,
  AdminCompanyStatus,
  ListAdminCompaniesQueryDto,
  OrganizationStatus,
  UpdateAdminCompanyStatusDto,
} from '../../dtos/admin/admin-company.dto.js';
import { AppError } from '../../errors/app.error.js';
import type { UserStatus } from '../../models/user.model.js';
import type {
  IAdminCompanyRepository,
  RecruiterWithOrganization,
} from '../../repositories/interfaces/admin/admin-company.repository.interface.js';
import type { IAdminCompanyService } from '../interfaces/admin/admin-company.service.interface.js';

const DEFAULT_PAGE = 1;
const DEFAULT_LIMIT = 20;

function mapAccountStatusToCompanyStatus(accountStatus: UserStatus): AdminCompanyStatus {
  switch (accountStatus) {
    case 'ACTIVE':
      return 'verified';
    case 'SUSPENDED':
      return 'rejected';
    case 'UNVERIFIED':
    case 'INVITED':
    default:
      return 'pending';
  }
}

function mapOrganizationStatusToCompanyStatus(
  organizationStatus: OrganizationStatus,
): AdminCompanyStatus {
  switch (organizationStatus) {
    case 'VERIFIED':
      return 'verified';
    case 'REJECTED':
    case 'SUSPENDED':
      return 'rejected';
    case 'PENDING':
    default:
      return 'pending';
  }
}

function extractEmailDomain(email: string): string {
  const parts = email.trim().toLowerCase().split('@');
  return parts[1] ?? '';
}

function toAdminCompanyDto({ user, organization }: RecruiterWithOrganization): AdminCompanyDto {
  const email = organization?.contactEmail ?? user.email;
  const domain = organization?.domain ?? extractEmailDomain(email);

  return {
    id: user.id,
    organizationId: organization?.id ?? null,
    name: organization?.name ?? user.name,
    email,
    domain,
    website: organization?.website ?? null,
    description: organization?.description ?? null,
    owner: {
      id: user.id,
      name: user.name,
      email: user.email,
    },
    accountStatus: user.status,
    organizationStatus: organization?.status ?? null,
    status: organization
      ? mapOrganizationStatusToCompanyStatus(organization.status)
      : mapAccountStatusToCompanyStatus(user.status),
    createdAt: organization?.createdAt ?? user.createdAt,
    updatedAt: organization?.updatedAt ?? user.updatedAt,
  };
}

export class AdminCompanyService implements IAdminCompanyService {
  constructor(private readonly adminCompanyRepository: IAdminCompanyRepository) {}

  public async listCompanies(
    query: ListAdminCompaniesQueryDto = {},
  ): Promise<AdminCompaniesListResponseDto> {
    const result = await this.adminCompanyRepository.findRecruitersPage({
      tab: query.tab ?? 'all',
      search: query.search?.trim() || undefined,
      page: query.page ?? DEFAULT_PAGE,
      limit: query.limit ?? DEFAULT_LIMIT,
    });

    return {
      companies: result.rows.map(toAdminCompanyDto),
      stats: result.stats,
      pagination: {
        page: result.page,
        limit: result.limit,
        total: result.total,
        totalPages: result.totalPages,
      },
    };
  }

  public async getCompanyById(companyId: string): Promise<AdminCompanyDto> {
    const recruiter = await this.adminCompanyRepository.findRecruiterById(companyId);
    if (!recruiter) {
      throw AppError.notFound(RESPONSE_MESSAGES.ADMIN_COMPANY_NOT_FOUND);
    }
    return toAdminCompanyDto(recruiter);
  }

  public async updateCompanyStatus(
    companyId: string,
    input: UpdateAdminCompanyStatusDto,
  ): Promise<AdminCompanyDto> {
    const nextStatus: UserStatus = input.blocked ? 'SUSPENDED' : 'ACTIVE';
    const updated = await this.adminCompanyRepository.updateRecruiterStatus(
      companyId,
      nextStatus,
    );
    if (!updated) {
      throw AppError.notFound(RESPONSE_MESSAGES.ADMIN_COMPANY_NOT_FOUND);
    }
    return toAdminCompanyDto(updated);
  }

  public async deleteCompany(companyId: string): Promise<void> {
    const deleted = await this.adminCompanyRepository.deleteRecruiterById(companyId);
    if (!deleted) {
      throw AppError.notFound(RESPONSE_MESSAGES.ADMIN_COMPANY_NOT_FOUND);
    }
  }
}
