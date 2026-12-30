import type { OrganizationDbRecord } from '../../../db/schema/organizations.schema.js';
import type { User, UserStatus } from '../../../models/user.model.js';

export interface RecruiterWithOrganization {
  user: User;
  organization: OrganizationDbRecord | null;
}

export interface IAdminCompanyRepository {
  findAllRecruiters(): Promise<RecruiterWithOrganization[]>;
  findRecruiterById(companyId: string): Promise<RecruiterWithOrganization | null>;
  updateRecruiterStatus(
    companyId: string,
    status: UserStatus,
  ): Promise<RecruiterWithOrganization | null>;
  deleteRecruiterById(companyId: string): Promise<boolean>;
}
