import { and, desc, eq, ilike, isNull, or, sql, type SQL } from 'drizzle-orm';
import type { Database } from '../../../db/index.js';
import { organizations, users } from '../../../db/schema/index.js';
import type { OrganizationDbRecord } from '../../../db/schema/organizations.schema.js';
import type { AdminCompanyTab } from '../../../dtos/admin/admin-company.dto.js';
import type { UserStatus } from '../../../models/user.model.js';
import type {
  FindRecruitersPageQuery,
  IAdminCompanyRepository,
  RecruitersPageResult,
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

function escapeLikePattern(value: string): string {
  return value.replaceAll('\\', '\\\\').replaceAll('%', '\\%').replaceAll('_', '\\_');
}

function buildTabCondition(tab: AdminCompanyTab): SQL | undefined {
  switch (tab) {
    case 'verified':
      return or(
        eq(organizations.status, 'VERIFIED'),
        and(isNull(organizations.id), eq(users.status, 'ACTIVE')),
      );
    case 'rejected':
      return or(
        eq(organizations.status, 'REJECTED'),
        eq(organizations.status, 'SUSPENDED'),
        and(isNull(organizations.id), eq(users.status, 'SUSPENDED')),
      );
    case 'pending':
      return or(
        eq(organizations.status, 'PENDING'),
        and(
          isNull(organizations.id),
          or(eq(users.status, 'UNVERIFIED'), eq(users.status, 'INVITED')),
        ),
      );
    case 'all':
    default:
      return undefined;
  }
}

function buildSearchCondition(search?: string): SQL | undefined {
  const trimmed = search?.trim();
  if (!trimmed) {
    return undefined;
  }
  const pattern = `%${escapeLikePattern(trimmed)}%`;
  return or(
    ilike(organizations.name, pattern),
    ilike(users.name, pattern),
    ilike(organizations.contactEmail, pattern),
    ilike(users.email, pattern),
    ilike(organizations.domain, pattern),
  );
}

export class DrizzleAdminCompanyRepository implements IAdminCompanyRepository {
  constructor(private readonly db: Database) {}

  public async findRecruitersPage(
    query: FindRecruitersPageQuery,
  ): Promise<RecruitersPageResult> {
    const baseWhere = eq(users.role, 'RECRUITER');
    const verifiedExpr = buildTabCondition('verified')!;
    const rejectedExpr = buildTabCondition('rejected')!;
    const pendingExpr = buildTabCondition('pending')!;

    const tabCondition = buildTabCondition(query.tab);
    const searchCondition = buildSearchCondition(query.search);
    const filteredConditions: SQL[] = [baseWhere];
    if (tabCondition) filteredConditions.push(tabCondition);
    if (searchCondition) filteredConditions.push(searchCondition);
    const filteredWhere = and(...filteredConditions);

    const [statsRow] = await this.db
      .select({
        total: sql<number>`count(*)::int`,
        verified: sql<number>`count(*) filter (where ${verifiedExpr})::int`,
        pending: sql<number>`count(*) filter (where ${pendingExpr})::int`,
        rejected: sql<number>`count(*) filter (where ${rejectedExpr})::int`,
      })
      .from(users)
      .leftJoin(organizations, eq(organizations.ownerId, users.id))
      .where(baseWhere);

    const [countRow] = await this.db
      .select({ total: sql<number>`count(*)::int` })
      .from(users)
      .leftJoin(organizations, eq(organizations.ownerId, users.id))
      .where(filteredWhere);

    const total = countRow?.total ?? 0;
    const totalPages = Math.max(1, Math.ceil(total / query.limit));
    const safePage = Math.min(Math.max(1, query.page), totalPages);
    const offset = (safePage - 1) * query.limit;

    const rows =
      total === 0
        ? []
        : await this.db
            .select({
              user: users,
              organization: organizations,
            })
            .from(users)
            .leftJoin(organizations, eq(organizations.ownerId, users.id))
            .where(filteredWhere)
            .orderBy(
              desc(sql`COALESCE(${organizations.createdAt}, ${users.createdAt})`),
              desc(users.id),
            )
            .limit(query.limit)
            .offset(offset);

    return {
      rows: rows.map((row) => ({
        user: row.user,
        organization: row.organization ?? null,
      })),
      total,
      page: safePage,
      limit: query.limit,
      totalPages,
      stats: {
        total: statsRow?.total ?? 0,
        verified: statsRow?.verified ?? 0,
        pending: statsRow?.pending ?? 0,
        rejected: statsRow?.rejected ?? 0,
        flagged: 0,
      },
    };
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
