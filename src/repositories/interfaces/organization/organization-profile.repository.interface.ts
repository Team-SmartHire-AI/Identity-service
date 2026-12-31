import type {
  CreateOrganizationProfileInput,
  OrganizationProfile,
  UpdateOrganizationProfileInput,
} from '../../../models/organization-profile.model.js';

export interface IOrganizationProfileRepository {
  findByUserId(userId: string): Promise<OrganizationProfile | null>;
  create(data: CreateOrganizationProfileInput): Promise<OrganizationProfile>;
  updateByUserId(
    userId: string,
    data: UpdateOrganizationProfileInput,
  ): Promise<OrganizationProfile | null>;
}
