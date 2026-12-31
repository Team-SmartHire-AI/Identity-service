import { RESPONSE_MESSAGES } from '../../constants/index.ts';
import type {
  AdminProfileDto,
  UpdateAdminProfileRequestDto,
} from '../../dtos/admin/admin-profile.dto.ts';
import { AppError } from '../../errors/app.error.ts';
import type { User } from '../../models/user.model.ts';
import type { IAdminProfileRepository } from '../../repositories/interfaces/admin/admin-profile.repository.interface.ts';
import type { IAdminProfileService } from '../interfaces/admin/admin-profile.service.interface.ts';

function toAdminProfileDto(user: User): AdminProfileDto {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    status: user.status,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

export class AdminProfileService implements IAdminProfileService {
  constructor(private readonly adminProfileRepository: IAdminProfileRepository) {}

  public async getProfile(adminId: string): Promise<AdminProfileDto> {
    const admin = await this.adminProfileRepository.findAdminById(adminId);
    if (!admin || admin.role !== 'ADMIN' || admin.status !== 'ACTIVE') {
      throw AppError.forbidden(RESPONSE_MESSAGES.ADMIN_REQUIRED);
    }

    return toAdminProfileDto(admin);
  }

  public async updateProfile(
    adminId: string,
    input: UpdateAdminProfileRequestDto,
  ): Promise<AdminProfileDto> {
    const updated = await this.adminProfileRepository.updateAdminName(adminId, input.name.trim());
    if (!updated || updated.role !== 'ADMIN' || updated.status !== 'ACTIVE') {
      throw AppError.forbidden(RESPONSE_MESSAGES.ADMIN_REQUIRED);
    }

    return toAdminProfileDto(updated);
  }
}
