import type {
  NewOrganizationProfileRecord,
  OrganizationProfileRecord,
} from '../../../db/schema/organization-profiles.schema.js';

export interface IOrganizationProfileRepository {
  findByUserId(userId: string): Promise<OrganizationProfileRecord | null>;
  create(data: NewOrganizationProfileRecord): Promise<OrganizationProfileRecord>;
  updateByUserId(
    userId: string,
    data: Partial<NewOrganizationProfileRecord>,
  ): Promise<OrganizationProfileRecord | null>;
}
