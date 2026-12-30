import { eq } from 'drizzle-orm';
import type { Database } from '../../../db/index.js';
import {
  organizationProfiles,
  type NewOrganizationProfileRecord,
  type OrganizationProfileRecord,
} from '../../../db/schema/organization-profiles.schema.js';
import type { IOrganizationProfileRepository } from '../../interfaces/organization/organization-profile.repository.interface.js';

export class DrizzleOrganizationProfileRepository implements IOrganizationProfileRepository {
  constructor(private readonly db: Database) {}

  async findByUserId(userId: string): Promise<OrganizationProfileRecord | null> {
    const [record] = await this.db
      .select()
      .from(organizationProfiles)
      .where(eq(organizationProfiles.userId, userId))
      .limit(1);

    return record ?? null;
  }

  async create(data: NewOrganizationProfileRecord): Promise<OrganizationProfileRecord> {
    const [created] = await this.db.insert(organizationProfiles).values(data).returning();

    return created;
  }

  async updateByUserId(
    userId: string,
    data: Partial<NewOrganizationProfileRecord>,
  ): Promise<OrganizationProfileRecord | null> {
    const [updated] = await this.db
      .update(organizationProfiles)
      .set(data)
      .where(eq(organizationProfiles.userId, userId))
      .returning();

    return updated ?? null;
  }
}
