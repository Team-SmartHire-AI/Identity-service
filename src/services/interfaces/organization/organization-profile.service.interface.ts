import type {
  CreateOrganizationProfileRequestDto,
  OrganizationProfileDto,
  UpdateOrganizationProfileRequestDto,
} from '../../../dtos/organization/organization-profile.dto.js';

export interface IOrganizationProfileService {
  getProfile(userId: string): Promise<OrganizationProfileDto | null>;
  createProfile(
    userId: string,
    dto: CreateOrganizationProfileRequestDto,
  ): Promise<OrganizationProfileDto>;
  updateProfile(
    userId: string,
    dto: UpdateOrganizationProfileRequestDto,
  ): Promise<OrganizationProfileDto>;
}
