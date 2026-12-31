import type { OrganizationProfileRecord } from '../../../db/schema/organization-profiles.schema.ts';
import type {
  AdminCompanyStatsDto,
  AdminCompanyTab,
} from '../../../dtos/admin/admin-company.dto.ts';
import type { User, UserStatus } from '../../../models/user.model.ts';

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
    expectedCurrentStatus?: UserStatus,
  ): Promise<RecruiterWithOrganization | null>;
  deleteRecruiterById(companyId: string): Promise<boolean>;
}
