import type { User, UserStatus } from '../../../models/user.model.js';

export interface IAdminCompanyRepository {
  findAllRecruiters(): Promise<User[]>;
  findRecruiterById(companyId: string): Promise<User | null>;
  updateRecruiterStatus(companyId: string, status: UserStatus): Promise<User | null>;
  deleteRecruiterById(companyId: string): Promise<boolean>;
}
