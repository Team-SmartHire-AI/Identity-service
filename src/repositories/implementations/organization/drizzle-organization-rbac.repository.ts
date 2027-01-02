import { and, asc, desc, eq, ilike, inArray, or, sql, type SQL } from 'drizzle-orm';
import {
  DEFAULT_SYSTEM_ROLE_PERMISSIONS,
  MANAGEMENT_AUTHORITY_SYSTEM_ROLE_KEYS,
  ORGANIZATION_SYSTEM_ROLE_KEYS,
  SYSTEM_ROLE_DESCRIPTIONS,
  SYSTEM_ROLE_DISPLAY_NAMES,
  normalizeOrganizationRoleName,
  type OrganizationPermissionCode,
  type OrganizationSystemRoleKey,
} from '../../../constants/organization-rbac.constants';
import { RESPONSE_MESSAGES } from '../../../constants/messages.constants';
import type { Database } from '../../../db/index';
import {
  organizationAuditLogs,
  organizationMemberships,
  organizationProfiles,
  organizationRolePermissions,
  organizationRoles,
  permissions,
  users,
} from '../../../db/schema/index';
import type { OrganizationAuditLogInput } from '../../../dtos/organization/organization-rbac.dto';
import { AppError } from '../../../errors/app.error';
import type {
  CreateCustomRoleInput,
  FindOrganizationMembersQuery,
  IOrganizationAuditLogRepository,
  IOrganizationInvitationReferenceCounter,
  IOrganizationMembershipRepository,
  IOrganizationRoleRepository,
  IOrganizationTransactionManager,
  IPermissionRepository,
  OrganizationMembershipDetail,
  OrganizationMembersPage,
  OrganizationRoleEntity,
  OrganizationRoleWithPermissions,
  OrganizationTransactionRepositories,
  PermissionEntity,
  UpdateCustomRoleInput,
} from '../../interfaces/organization/organization-rbac.repository.interface';

type DbExecutor = Pick<Database, 'select' | 'insert' | 'update' | 'delete'>;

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

function escapeLikePattern(value: string): string {
  return value.replaceAll('\\', '\\\\').replaceAll('%', '\\%').replaceAll('_', '\\_');
}

function toRoleEntity(row: typeof organizationRoles.$inferSelect): OrganizationRoleEntity {
  return {
    id: row.id,
    organizationId: row.organizationId,
    name: row.name,
    normalizedName: row.normalizedName,
    description: row.description,
    systemRoleKey: row.systemRoleKey,
    isSystem: row.isSystem,
    createdBy: row.createdBy,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function toMembershipDetail(row: {
  membership: typeof organizationMemberships.$inferSelect;
  userName: string;
  userEmail: string;
  roleName: string;
  roleSystemKey: OrganizationSystemRoleKey | null;
  roleIsSystem: boolean;
}): OrganizationMembershipDetail {
  return {
    id: row.membership.id,
    organizationId: row.membership.organizationId,
    userId: row.membership.userId,
    roleId: row.membership.roleId,
    status: row.membership.status,
    joinedAt: row.membership.joinedAt,
    updatedAt: row.membership.updatedAt,
    revokedAt: row.membership.revokedAt,
    revokedBy: row.membership.revokedBy,
    userName: row.userName,
    userEmail: row.userEmail,
    roleName: row.roleName,
    roleSystemKey: row.roleSystemKey,
    roleIsSystem: row.roleIsSystem,
  };
}

export class DrizzlePermissionRepository implements IPermissionRepository {
  constructor(private readonly db: DbExecutor) {}

  async findAll(): Promise<PermissionEntity[]> {
    const rows = await this.db
      .select()
      .from(permissions)
      .orderBy(asc(permissions.resource), asc(permissions.action));

    return rows.map((row) => ({
      id: row.id,
      code: row.code as OrganizationPermissionCode,
      resource: row.resource,
      action: row.action,
      description: row.description,
    }));
  }

  async findByCodes(codes: readonly OrganizationPermissionCode[]): Promise<PermissionEntity[]> {
    if (codes.length === 0) {
      return [];
    }
    const rows = await this.db
      .select()
      .from(permissions)
      .where(inArray(permissions.code, [...codes]));

    return rows.map((row) => ({
      id: row.id,
      code: row.code as OrganizationPermissionCode,
      resource: row.resource,
      action: row.action,
      description: row.description,
    }));
  }

  async findCodesByRoleId(roleId: string): Promise<OrganizationPermissionCode[]> {
    const rows = await this.db
      .select({ code: permissions.code })
      .from(organizationRolePermissions)
      .innerJoin(permissions, eq(permissions.id, organizationRolePermissions.permissionId))
      .where(eq(organizationRolePermissions.roleId, roleId))
      .orderBy(asc(permissions.code));

    return rows.map((row) => row.code as OrganizationPermissionCode);
  }
}

export class DrizzleOrganizationRoleRepository implements IOrganizationRoleRepository {
  constructor(private readonly db: DbExecutor) {}

  private async attachPermissions(
    roles: OrganizationRoleEntity[],
  ): Promise<OrganizationRoleWithPermissions[]> {
    if (roles.length === 0) {
      return [];
    }
    const roleIds = roles.map((role) => role.id);
    const mappings = await this.db
      .select({
        roleId: organizationRolePermissions.roleId,
        code: permissions.code,
      })
      .from(organizationRolePermissions)
      .innerJoin(permissions, eq(permissions.id, organizationRolePermissions.permissionId))
      .where(inArray(organizationRolePermissions.roleId, roleIds))
      .orderBy(asc(permissions.code));

    const permsByRole = new Map<string, OrganizationPermissionCode[]>();
    for (const row of mappings) {
      const list = permsByRole.get(row.roleId) ?? [];
      list.push(row.code as OrganizationPermissionCode);
      permsByRole.set(row.roleId, list);
    }

    return roles.map((role) => ({
      ...role,
      permissions: permsByRole.get(role.id) ?? [],
    }));
  }

  async findByOrganizationId(organizationId: string): Promise<OrganizationRoleWithPermissions[]> {
    const rows = await this.db
      .select()
      .from(organizationRoles)
      .where(eq(organizationRoles.organizationId, organizationId))
      .orderBy(desc(organizationRoles.isSystem), asc(organizationRoles.name));

    return this.attachPermissions(rows.map(toRoleEntity));
  }

  async findById(
    organizationId: string,
    roleId: string,
  ): Promise<OrganizationRoleWithPermissions | null> {
    const [row] = await this.db
      .select()
      .from(organizationRoles)
      .where(
        and(eq(organizationRoles.organizationId, organizationId), eq(organizationRoles.id, roleId)),
      )
      .limit(1);

    if (!row) {
      return null;
    }

    const [withPerms] = await this.attachPermissions([toRoleEntity(row)]);
    return withPerms ?? null;
  }

  async findByNormalizedName(
    organizationId: string,
    normalizedName: string,
  ): Promise<OrganizationRoleEntity | null> {
    const [row] = await this.db
      .select()
      .from(organizationRoles)
      .where(
        and(
          eq(organizationRoles.organizationId, organizationId),
          eq(organizationRoles.normalizedName, normalizedName),
        ),
      )
      .limit(1);

    return row ? toRoleEntity(row) : null;
  }

  async findBySystemRoleKey(
    organizationId: string,
    systemRoleKey: OrganizationSystemRoleKey,
  ): Promise<OrganizationRoleEntity | null> {
    const [row] = await this.db
      .select()
      .from(organizationRoles)
      .where(
        and(
          eq(organizationRoles.organizationId, organizationId),
          eq(organizationRoles.systemRoleKey, systemRoleKey),
        ),
      )
      .limit(1);

    return row ? toRoleEntity(row) : null;
  }

  async createCustomRole(input: CreateCustomRoleInput): Promise<OrganizationRoleEntity> {
    try {
      const [created] = await this.db
        .insert(organizationRoles)
        .values({
          organizationId: input.organizationId,
          name: input.name,
          normalizedName: input.normalizedName,
          description: input.description,
          systemRoleKey: null,
          isSystem: false,
          createdBy: input.createdBy,
        })
        .returning();

      return toRoleEntity(created);
    } catch (error) {
      if (hasPostgresErrorCode(error, '23505')) {
        throw AppError.conflict(RESPONSE_MESSAGES.ORGANIZATION_ROLE_NAME_EXISTS);
      }
      throw error;
    }
  }

  async updateCustomRole(
    organizationId: string,
    roleId: string,
    input: UpdateCustomRoleInput,
  ): Promise<OrganizationRoleEntity | null> {
    try {
      const [updated] = await this.db
        .update(organizationRoles)
        .set({
          updatedAt: new Date(),
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.normalizedName !== undefined ? { normalizedName: input.normalizedName } : {}),
          ...(input.description !== undefined ? { description: input.description } : {}),
        })
        .where(
          and(
            eq(organizationRoles.organizationId, organizationId),
            eq(organizationRoles.id, roleId),
            eq(organizationRoles.isSystem, false),
          ),
        )
        .returning();

      return updated ? toRoleEntity(updated) : null;
    } catch (error) {
      if (hasPostgresErrorCode(error, '23505')) {
        throw AppError.conflict(RESPONSE_MESSAGES.ORGANIZATION_ROLE_NAME_EXISTS);
      }
      throw error;
    }
  }

  async deleteCustomRole(organizationId: string, roleId: string): Promise<boolean> {
    try {
      const deleted = await this.db
        .delete(organizationRoles)
        .where(
          and(
            eq(organizationRoles.organizationId, organizationId),
            eq(organizationRoles.id, roleId),
            eq(organizationRoles.isSystem, false),
          ),
        )
        .returning({ id: organizationRoles.id });

      return deleted.length > 0;
    } catch (error) {
      if (hasPostgresErrorCode(error, '23503')) {
        throw AppError.conflict(RESPONSE_MESSAGES.ORGANIZATION_ROLE_IN_USE);
      }
      throw error;
    }
  }

  async replaceRolePermissions(roleId: string, permissionIds: string[]): Promise<void> {
    await this.db
      .delete(organizationRolePermissions)
      .where(eq(organizationRolePermissions.roleId, roleId));

    if (permissionIds.length === 0) {
      return;
    }

    await this.db
      .insert(organizationRolePermissions)
      .values(permissionIds.map((permissionId) => ({ roleId, permissionId })))
      .onConflictDoNothing();
  }

  async ensureSystemRoles(
    organizationId: string,
    ownerUserId: string,
  ): Promise<Record<OrganizationSystemRoleKey, OrganizationRoleEntity>> {
    const permRepo = new DrizzlePermissionRepository(this.db);
    const allPerms = await permRepo.findAll();
    const permIdByCode = new Map<string, string>(allPerms.map((p) => [p.code, p.id]));

    const result = {} as Record<OrganizationSystemRoleKey, OrganizationRoleEntity>;
    for (const key of ORGANIZATION_SYSTEM_ROLE_KEYS) {
      const name = SYSTEM_ROLE_DISPLAY_NAMES[key];
      const normalizedName = normalizeOrganizationRoleName(name);
      await this.db
        .insert(organizationRoles)
        .values({
          organizationId,
          name,
          normalizedName,
          description: SYSTEM_ROLE_DESCRIPTIONS[key],
          systemRoleKey: key,
          isSystem: true,
          createdBy: ownerUserId,
        })
        .onConflictDoNothing();

      const existing = await this.findBySystemRoleKey(organizationId, key);
      if (!existing) {
        throw AppError.internal(`Failed to initialize system role ${key}`);
      }
      result[key] = existing;

      const permissionIds = DEFAULT_SYSTEM_ROLE_PERMISSIONS[key]
        .map((code) => permIdByCode.get(code))
        .filter((id): id is string => Boolean(id));

      if (permissionIds.length > 0) {
        await this.db
          .insert(organizationRolePermissions)
          .values(permissionIds.map((permissionId) => ({ roleId: existing.id, permissionId })))
          .onConflictDoNothing();
      }
    }

    return result;
  }
}

export class DrizzleOrganizationMembershipRepository implements IOrganizationMembershipRepository {
  constructor(private readonly db: DbExecutor) {}

  async findActiveByUserAndOrg(
    userId: string,
    organizationId: string,
  ): Promise<OrganizationMembershipDetail | null> {
    const [row] = await this.db
      .select({
        membership: organizationMemberships,
        userName: users.name,
        userEmail: users.email,
        roleName: organizationRoles.name,
        roleSystemKey: organizationRoles.systemRoleKey,
        roleIsSystem: organizationRoles.isSystem,
      })
      .from(organizationMemberships)
      .innerJoin(users, eq(users.id, organizationMemberships.userId))
      .innerJoin(organizationRoles, eq(organizationRoles.id, organizationMemberships.roleId))
      .where(
        and(
          eq(organizationMemberships.userId, userId),
          eq(organizationMemberships.organizationId, organizationId),
          eq(organizationMemberships.status, 'ACTIVE'),
        ),
      )
      .limit(1);

    return row ? toMembershipDetail(row) : null;
  }

  async findById(
    organizationId: string,
    membershipId: string,
  ): Promise<OrganizationMembershipDetail | null> {
    const [row] = await this.db
      .select({
        membership: organizationMemberships,
        userName: users.name,
        userEmail: users.email,
        roleName: organizationRoles.name,
        roleSystemKey: organizationRoles.systemRoleKey,
        roleIsSystem: organizationRoles.isSystem,
      })
      .from(organizationMemberships)
      .innerJoin(users, eq(users.id, organizationMemberships.userId))
      .innerJoin(organizationRoles, eq(organizationRoles.id, organizationMemberships.roleId))
      .where(
        and(
          eq(organizationMemberships.organizationId, organizationId),
          eq(organizationMemberships.id, membershipId),
        ),
      )
      .limit(1);

    return row ? toMembershipDetail(row) : null;
  }

  async findPage(query: FindOrganizationMembersQuery): Promise<OrganizationMembersPage> {
    const conditions: SQL[] = [eq(organizationMemberships.organizationId, query.organizationId)];
    if (query.roleId) {
      conditions.push(eq(organizationMemberships.roleId, query.roleId));
    }
    if (query.status) {
      conditions.push(eq(organizationMemberships.status, query.status));
    }
    const trimmedSearch = query.search?.trim();
    if (trimmedSearch) {
      const pattern = `%${escapeLikePattern(trimmedSearch)}%`;
      const searchExpr = or(ilike(users.name, pattern), ilike(users.email, pattern));
      if (searchExpr) {
        conditions.push(searchExpr);
      }
    }

    const whereClause = and(...conditions);
    const [countRow] = await this.db
      .select({ total: sql<number>`count(*)::int` })
      .from(organizationMemberships)
      .innerJoin(users, eq(users.id, organizationMemberships.userId))
      .where(whereClause);

    const total = countRow?.total ?? 0;
    const totalPages = Math.max(1, Math.ceil(total / query.limit));
    const page = Math.min(Math.max(1, query.page), totalPages);
    const offset = (page - 1) * query.limit;

    const rows =
      total === 0
        ? []
        : await this.db
            .select({
              membership: organizationMemberships,
              userName: users.name,
              userEmail: users.email,
              roleName: organizationRoles.name,
              roleSystemKey: organizationRoles.systemRoleKey,
              roleIsSystem: organizationRoles.isSystem,
            })
            .from(organizationMemberships)
            .innerJoin(users, eq(users.id, organizationMemberships.userId))
            .innerJoin(organizationRoles, eq(organizationRoles.id, organizationMemberships.roleId))
            .where(whereClause)
            .orderBy(desc(organizationMemberships.joinedAt), asc(users.name))
            .limit(query.limit)
            .offset(offset);

    return {
      rows: rows.map(toMembershipDetail),
      pagination: {
        page,
        limit: query.limit,
        total,
        totalPages,
      },
    };
  }

  async createOrActivate(
    organizationId: string,
    userId: string,
    roleId: string,
  ): Promise<OrganizationMembershipDetail> {
    try {
      const [upserted] = await this.db
        .insert(organizationMemberships)
        .values({
          organizationId,
          userId,
          roleId,
          status: 'ACTIVE',
          revokedAt: null,
          revokedBy: null,
        })
        .onConflictDoUpdate({
          target: [organizationMemberships.organizationId, organizationMemberships.userId],
          set: {
            roleId,
            status: 'ACTIVE',
            revokedAt: null,
            revokedBy: null,
          },
        })
        .returning({ id: organizationMemberships.id });

      const detail = await this.findById(organizationId, upserted.id);
      if (!detail) {
        throw AppError.internal('Failed to load created organization membership');
      }
      return detail;
    } catch (error) {
      if (hasPostgresErrorCode(error, '23503')) {
        throw AppError.badRequest(RESPONSE_MESSAGES.ORGANIZATION_CROSS_TENANT_ROLE);
      }
      throw error;
    }
  }

  async updateRole(
    organizationId: string,
    membershipId: string,
    roleId: string,
  ): Promise<OrganizationMembershipDetail | null> {
    try {
      const [updated] = await this.db
        .update(organizationMemberships)
        .set({ roleId })
        .where(
          and(
            eq(organizationMemberships.organizationId, organizationId),
            eq(organizationMemberships.id, membershipId),
            eq(organizationMemberships.status, 'ACTIVE'),
          ),
        )
        .returning({ id: organizationMemberships.id });

      if (!updated) {
        return null;
      }
      return this.findById(organizationId, updated.id);
    } catch (error) {
      if (hasPostgresErrorCode(error, '23503')) {
        throw AppError.badRequest(RESPONSE_MESSAGES.ORGANIZATION_CROSS_TENANT_ROLE);
      }
      throw error;
    }
  }

  async revoke(
    organizationId: string,
    membershipId: string,
    revokedBy: string,
  ): Promise<OrganizationMembershipDetail | null> {
    const [updated] = await this.db
      .update(organizationMemberships)
      .set({
        status: 'REVOKED',
        revokedAt: new Date(),
        revokedBy,
      })
      .where(
        and(
          eq(organizationMemberships.organizationId, organizationId),
          eq(organizationMemberships.id, membershipId),
          eq(organizationMemberships.status, 'ACTIVE'),
        ),
      )
      .returning({ id: organizationMemberships.id });

    if (!updated) {
      return null;
    }
    return this.findById(organizationId, updated.id);
  }

  async countByRoleId(organizationId: string, roleId: string): Promise<number> {
    const [row] = await this.db
      .select({ total: sql<number>`count(*)::int` })
      .from(organizationMemberships)
      .where(
        and(
          eq(organizationMemberships.organizationId, organizationId),
          eq(organizationMemberships.roleId, roleId),
        ),
      );
    return row?.total ?? 0;
  }

  async countActiveWithManagementAuthority(organizationId: string): Promise<number> {
    const mgmtKeys = [...MANAGEMENT_AUTHORITY_SYSTEM_ROLE_KEYS];
    const [row] = await this.db
      .select({ total: sql<number>`count(*)::int` })
      .from(organizationMemberships)
      .innerJoin(organizationRoles, eq(organizationRoles.id, organizationMemberships.roleId))
      .where(
        and(
          eq(organizationMemberships.organizationId, organizationId),
          eq(organizationMemberships.status, 'ACTIVE'),
          inArray(organizationRoles.systemRoleKey, mgmtKeys),
        ),
      );
    return row?.total ?? 0;
  }
}

export class DrizzleOrganizationAuditLogRepository implements IOrganizationAuditLogRepository {
  constructor(private readonly db: DbExecutor) {}

  async record(entry: OrganizationAuditLogInput): Promise<void> {
    await this.db.insert(organizationAuditLogs).values({
      organizationId: entry.organizationId,
      performedBy: entry.performedBy,
      targetType: entry.targetType,
      targetId: entry.targetId,
      action: entry.action,
      oldValues: entry.oldValues,
      newValues: entry.newValues,
    });
  }
}

export class DrizzleOrganizationTransactionManager implements IOrganizationTransactionManager {
  constructor(private readonly db: Database) {}

  async runInOrganizationTransaction<T>(
    organizationId: string,
    work: (repos: OrganizationTransactionRepositories) => Promise<T>,
  ): Promise<T> {
    return this.db.transaction(async (tx) => {
      // Consistent organization-level row lock to serialize concurrent role/member mutations.
      const [org] = await tx
        .select({ id: organizationProfiles.id })
        .from(organizationProfiles)
        .where(eq(organizationProfiles.id, organizationId))
        .for('update');

      if (!org) {
        throw AppError.notFound(RESPONSE_MESSAGES.ORGANIZATION_NOT_FOUND);
      }

      return work({
        roleRepository: new DrizzleOrganizationRoleRepository(tx),
        permissionRepository: new DrizzlePermissionRepository(tx),
        membershipRepository: new DrizzleOrganizationMembershipRepository(tx),
        auditLogRepository: new DrizzleOrganizationAuditLogRepository(tx),
      });
    });
  }
}

export class NoOpInvitationReferenceCounter implements IOrganizationInvitationReferenceCounter {
  async countPendingByRoleId(): Promise<number> {
    return 0;
  }
}
