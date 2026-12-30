import { and, desc, eq } from 'drizzle-orm';
import type { Database } from '../../../db/index.js';
import { organizations, users } from '../../../db/schema/index.js';
import type { OrganizationDbRecord } from '../../../db/schema/organizations.schema.js';
import type { UserStatus } from '../../../models/user.model.js';
import type {
  IAdminCompanyRepository,
  RecruiterWithOrganization,
} from '../../interfaces/admin/admin-company.repository.interface.js';

function mapUserStatusToOrgStatus(
  status: UserStatus,
): OrganizationDbRecord['status'] | null {
  switch (status) {
    case 'SUSPENDED':
      return 'SUSPENDED';
    case 'ACTIVE':
      return 'VERIFIED';
    case 'UNVERIFIED':
    case 'INVITED':
      return 'PENDING';
    default:
      return null;
  }
}

export class DrizzleAdminCompanyRepository implements IAdminCompanyRepository {
  constructor(private readonly db: Database) {}

  public async findAllRecruiters(): Promise<RecruiterWithOrganization[]> {
    const rows = await this.db
      .select({
        user: users,
        organization: organizations,
      })
      .from(users)
      .leftJoin(organizations, eq(organizations.ownerId, users.id))
      .where(eq(users.role, 'RECRUITER'))
      .orderBy(desc(users.createdAt), desc(users.id));

    return rows.map((row) => ({
      user: row.user,
      organization: row.organization ?? null,
    }));
  }

  public async findRecruiterById(
    companyId: string,
  ): Promise<RecruiterWithOrganization | null> {
    const [row] = await this.db
      .select({
        user: users,
        organization: organizations,
      })
      .from(users)
      .leftJoin(organizations, eq(organizations.ownerId, users.id))
      .where(and(eq(users.id, companyId), eq(users.role, 'RECRUITER')))
      .limit(1);

    if (!row) {
      return null;
    }

    return {
      user: row.user,
      organization: row.organization ?? null,
    };
  }

  public async updateRecruiterStatus(
    companyId: string,
    status: UserStatus,
  ): Promise<RecruiterWithOrganization | null> {
    return this.db.transaction(async (tx) => {
      const [updatedUser] = await tx
        .update(users)
        .set({ status })
        .where(and(eq(users.id, companyId), eq(users.role, 'RECRUITER')))
        .returning();

      if (!updatedUser) {
        return null;
      }

      const orgStatus = mapUserStatusToOrgStatus(status);
      const [updatedOrg] = orgStatus
        ? await tx
            .update(organizations)
            .set({ status: orgStatus })
            .where(eq(organizations.ownerId, companyId))
            .returning()
        : await tx
            .select()
            .from(organizations)
            .where(eq(organizations.ownerId, companyId))
            .limit(1);

      return {
        user: updatedUser,
        organization: updatedOrg ?? null,
      };
    });
  }

  public async deleteRecruiterById(companyId: string): Promise<boolean> {
    return this.db.transaction(async (tx) => {
      const [existing] = await tx
        .select({ id: users.id })
        .from(users)
        .where(and(eq(users.id, companyId), eq(users.role, 'RECRUITER')))
        .limit(1);

      if (!existing) {
        return false;
      }

      await tx.delete(organizations).where(eq(organizations.ownerId, companyId));
      const deleted = await tx
        .delete(users)
        .where(and(eq(users.id, companyId), eq(users.role, 'RECRUITER')))
        .returning({ id: users.id });

      return deleted.length > 0;
    });
  }
}
