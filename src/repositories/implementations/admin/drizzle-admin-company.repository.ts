import { and, desc, eq, ilike, or, sql, type SQL } from 'drizzle-orm';
import type { Database } from '../../../db/index.ts';
import { organizationProfiles, users } from '../../../db/schema/index.ts';
import type { AdminCompanyTab } from '../../../dtos/admin/admin-company.dto.ts';
import type { UserStatus } from '../../../models/user.model.ts';
import type {
  FindRecruitersPageQuery,
  IAdminCompanyRepository,
  RecruitersPageResult,
  RecruiterWithOrganization,
} from '../../interfaces/admin/admin-company.repository.interface.ts';

function escapeLikePattern(value: string): string {
  return value.replaceAll('\\', '\\\\').replaceAll('%', '\\%').replaceAll('_', '\\_');
}

function buildTabCondition(tab: AdminCompanyTab): SQL | undefined {
  switch (tab) {
    case 'verified':
      return eq(users.status, 'ACTIVE');
    case 'rejected':
      return eq(users.status, 'SUSPENDED');
    case 'pending':
      return or(eq(users.status, 'UNVERIFIED'), eq(users.status, 'INVITED'));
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
    ilike(organizationProfiles.name, pattern),
    ilike(users.name, pattern),
    ilike(users.email, pattern),
    ilike(organizationProfiles.location, pattern),
    ilike(organizationProfiles.industry, pattern),
    ilike(organizationProfiles.websiteUrl, pattern),
  );
}

export class DrizzleAdminCompanyRepository implements IAdminCompanyRepository {
  constructor(private readonly db: Database) {}

  public async findRecruitersPage(query: FindRecruitersPageQuery): Promise<RecruitersPageResult> {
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
      .leftJoin(organizationProfiles, eq(organizationProfiles.userId, users.id))
      .where(baseWhere);

    const [countRow] = await this.db
      .select({ total: sql<number>`count(*)::int` })
      .from(users)
      .leftJoin(organizationProfiles, eq(organizationProfiles.userId, users.id))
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
              organization: organizationProfiles,
            })
            .from(users)
            .leftJoin(organizationProfiles, eq(organizationProfiles.userId, users.id))
            .where(filteredWhere)
            .orderBy(
              desc(sql`COALESCE(${organizationProfiles.createdAt}, ${users.createdAt})`),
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

  public async findRecruiterById(companyId: string): Promise<RecruiterWithOrganization | null> {
    const [row] = await this.db
      .select({
        user: users,
        organization: organizationProfiles,
      })
      .from(users)
      .leftJoin(organizationProfiles, eq(organizationProfiles.userId, users.id))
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
    expectedCurrentStatus?: UserStatus,
  ): Promise<RecruiterWithOrganization | null> {
    const conditions: SQL[] = [eq(users.id, companyId), eq(users.role, 'RECRUITER')];
    if (expectedCurrentStatus) {
      conditions.push(eq(users.status, expectedCurrentStatus));
      conditions.push(
        sql`EXISTS (SELECT 1 FROM ${organizationProfiles} WHERE ${organizationProfiles.userId} = ${users.id})`,
      );
    }

    const [updatedUser] = await this.db
      .update(users)
      .set({ status })
      .where(and(...conditions))
      .returning();

    if (!updatedUser) {
      return null;
    }

    const [organization] = await this.db
      .select()
      .from(organizationProfiles)
      .where(eq(organizationProfiles.userId, companyId))
      .limit(1);

    return {
      user: updatedUser,
      organization: organization ?? null,
    };
  }

  public async deleteRecruiterById(companyId: string): Promise<boolean> {
    // organization_profiles.user_id has ON DELETE CASCADE.
    const deleted = await this.db
      .delete(users)
      .where(and(eq(users.id, companyId), eq(users.role, 'RECRUITER')))
      .returning({ id: users.id });

    return deleted.length > 0;
  }
}
