import type { User } from '../../../models/user.model.ts';

export interface IAdminProfileRepository {
  findAdminById(adminId: string): Promise<User | null>;
  updateAdminName(adminId: string, name: string): Promise<User | null>;
}
