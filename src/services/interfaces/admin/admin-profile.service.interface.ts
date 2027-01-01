import type {
  AdminProfileDto,
  UpdateAdminProfileRequestDto,
} from '../../../dtos/admin/admin-profile.dto';

export interface IAdminProfileService {
  getProfile(adminId: string): Promise<AdminProfileDto>;
  updateProfile(adminId: string, input: UpdateAdminProfileRequestDto): Promise<AdminProfileDto>;
}
