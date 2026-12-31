import type { OrganizationProfileRecord } from '../../../db/schema/organization-profiles.schema.js';
import type {
  AdminCompanyStatsDto,
  AdminCompanyTab,
} from '../../../dtos/admin/admin-company.dto.js';
import type { User, UserStatus } from '../../../models/user.model.js';

export interface RecruiterWithOrganization {
  user: User;
  organization: OrganizationProfileRecord | null;
}

export interface FindRecruitersPageQuery {
  tab: AdminCompanyTab;
  search?: string;
  page: number;
  limit: number;
}

export interface RecruitersPageResult {
  rows: RecruiterWithOrganization[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  stats: AdminCompanyStatsDto;
}

export interface IAdminCompanyRepository {
  findRecruitersPage(query: FindRecruitersPageQuery): Promise<RecruitersPageResult>;
  findRecruiterById(companyId: string): Promise<RecruiterWithOrganization | null>;
  updateRecruiterStatus(
    companyId: string,
    status: UserStatus,
  ): Promise<RecruiterWithOrganization | null>;
  deleteRecruiterById(companyId: string): Promise<boolean>;
}
