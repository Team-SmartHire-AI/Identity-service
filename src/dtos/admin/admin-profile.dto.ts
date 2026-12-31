import type { UserRole, UserStatus } from '../../models/user.model.ts';

export interface AdminProfileDto {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  status: UserStatus;
  createdAt: Date;
  updatedAt: Date;
}

export interface UpdateAdminProfileRequestDto {
  name: string;
}
