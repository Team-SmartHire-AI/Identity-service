import { RESPONSE_MESSAGES } from '../../constants/index.ts';
import type {
  AdminCompaniesListResponseDto,
  AdminCompanyDto,
  AdminCompanyStatus,
  ListAdminCompaniesQueryDto,
  UpdateAdminCompanyStatusDto,
} from '../../dtos/admin/admin-company.dto.ts';
import { AppError } from '../../errors/app.error.ts';
import type { UserStatus } from '../../models/user.model.ts';
import type {
  IAdminCompanyRepository,
  RecruiterWithOrganization,
} from '../../repositories/interfaces/admin/admin-company.repository.interface.ts';
import type { IAdminCompanyService } from '../interfaces/admin/admin-company.service.interface.ts';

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

function mapAccountStatusToOrgStatus(accountStatus: UserStatus): string {
  switch (accountStatus) {
    case 'ACTIVE':
      return 'VERIFIED';
    case 'SUSPENDED':
      return 'SUSPENDED';
    case 'UNVERIFIED':
    case 'INVITED':
    default:
      return 'PENDING';
  }
}

function extractEmailDomain(email: string): string {
  const parts = email.trim().toLowerCase().split('@');
  return parts[1] ?? '';
}

function toAdminCompanyDto({ user, organization }: RecruiterWithOrganization): AdminCompanyDto {
  return {
    id: user.id,
    organizationId: organization?.id ?? null,
    name: organization?.name ?? user.name,
    email: user.email,
    domain: extractEmailDomain(user.email),
    website: organization?.websiteUrl ?? null,
    description: organization?.about ?? organization?.shortDescription ?? null,
    shortDescription: organization?.shortDescription ?? null,
    location: organization?.location ?? null,
    industry: organization?.industry ?? null,
    employeeCount: organization?.employeeCount ?? null,
    tags: organization?.tags ?? [],
    logoUrl: organization?.logoUrl ?? null,
    bannerUrl: organization?.bannerUrl ?? null,
    owner: {
      id: user.id,
      name: user.name,
      email: user.email,
    },
    accountStatus: user.status,
    organizationStatus: organization ? mapAccountStatusToOrgStatus(user.status) : null,
    status: mapAccountStatusToCompanyStatus(user.status),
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
    const existing = await this.adminCompanyRepository.findRecruiterById(companyId);
    if (!existing) {
      throw AppError.notFound(RESPONSE_MESSAGES.ADMIN_COMPANY_NOT_FOUND);
    }

    const hasVerifiedOrganization = existing.organization !== null;
    if (input.blocked) {
      if (existing.user.status !== 'ACTIVE' || !hasVerifiedOrganization) {
        throw AppError.conflict(RESPONSE_MESSAGES.ADMIN_COMPANY_BLOCK_REQUIRES_ACTIVE_VERIFIED);
      }
    } else if (existing.user.status !== 'SUSPENDED' || !hasVerifiedOrganization) {
      throw AppError.conflict(RESPONSE_MESSAGES.ADMIN_COMPANY_UNBLOCK_REQUIRES_SUSPENDED_VERIFIED);
    }

    const expectedCurrentStatus: UserStatus = input.blocked ? 'ACTIVE' : 'SUSPENDED';
    const nextStatus: UserStatus = input.blocked ? 'SUSPENDED' : 'ACTIVE';
    const updated = await this.adminCompanyRepository.updateRecruiterStatus(
      companyId,
      nextStatus,
      expectedCurrentStatus,
    );
    if (!updated) {
      throw AppError.conflict(RESPONSE_MESSAGES.ADMIN_COMPANY_STATUS_CONFLICT);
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
