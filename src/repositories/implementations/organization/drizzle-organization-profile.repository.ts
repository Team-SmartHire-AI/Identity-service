import { eq } from 'drizzle-orm';
import type { Database } from '../../../db/index.js';
import { organizationProfiles } from '../../../db/schema/organization-profiles.schema.js';
import { OrganizationProfileMapper } from '../../../mappers/organization-profile.mapper.js';
import type {
  CreateOrganizationProfileInput,
  OrganizationProfile,
  UpdateOrganizationProfileInput,
} from '../../../models/organization-profile.model.js';
import type { IOrganizationProfileRepository } from '../../interfaces/organization/organization-profile.repository.interface.js';

export class DrizzleOrganizationProfileRepository implements IOrganizationProfileRepository {
  constructor(private readonly db: Database) {}

  async findByUserId(userId: string): Promise<OrganizationProfile | null> {
    const [record] = await this.db
      .select()
      .from(organizationProfiles)
      .where(eq(organizationProfiles.userId, userId))
      .limit(1);

    return record ? OrganizationProfileMapper.toDomain(record) : null;
  }

  async create(data: CreateOrganizationProfileInput): Promise<OrganizationProfile> {
    const [created] = await this.db.insert(organizationProfiles).values(data).returning();

    return OrganizationProfileMapper.toDomain(created);
  }

  async updateByUserId(
    userId: string,
    data: UpdateOrganizationProfileInput,
  ): Promise<OrganizationProfile | null> {
    const [updated] = await this.db
      .update(organizationProfiles)
      .set(data)
      .where(eq(organizationProfiles.userId, userId))
      .returning();

    return updated ? OrganizationProfileMapper.toDomain(updated) : null;
  }
}
