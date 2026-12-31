import { eq } from 'drizzle-orm';
import { RESPONSE_MESSAGES } from '../../../constants/index.js';
import type { Database } from '../../../db/index.js';
import { organizationProfiles } from '../../../db/schema/organization-profiles.schema.js';
import { AppError } from '../../../errors/app.error.js';
import { OrganizationProfileMapper } from '../../../mappers/organization-profile.mapper.js';
import type {
  CreateOrganizationProfileInput,
  OrganizationProfile,
  UpdateOrganizationProfileInput,
} from '../../../models/organization-profile.model.js';
import type { IOrganizationProfileRepository } from '../../interfaces/organization/organization-profile.repository.interface.js';

interface PostgresDriverError {
  code?: string;
  cause?: unknown;
}

function hasPostgresErrorCode(error: unknown, targetCode: string): boolean {
  let current: unknown = error;
  for (let depth = 0; depth < 5 && typeof current === 'object' && current !== null; depth += 1) {
    const candidate = current as PostgresDriverError;
    if (candidate.code === targetCode) {
      return true;
    }
    current = candidate.cause;
  }
  return false;
}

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
    try {
      const [created] = await this.db.insert(organizationProfiles).values(data).returning();
      return OrganizationProfileMapper.toDomain(created);
    } catch (error) {
      if (hasPostgresErrorCode(error, '23505')) {
        throw AppError.conflict(RESPONSE_MESSAGES.ORGANIZATION_PROFILE_ALREADY_EXISTS);
      }
      throw error;
    }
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
