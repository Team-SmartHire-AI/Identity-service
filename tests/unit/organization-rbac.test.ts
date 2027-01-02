import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SYSTEM_ROLE_PERMISSIONS,
  ORGANIZATION_PERMISSION_CATALOG,
  ORGANIZATION_PERMISSION_CODES,
  OWNER_ONLY_PERMISSION_CODES,
  type OrganizationPermissionCode,
  type OrganizationSystemRoleKey,
} from '../../src/constants/organization-rbac.constants';
import type { OrganizationAuditLogInput } from '../../src/dtos/organization/organization-rbac.dto';
import { AppError } from '../../src/errors/app.error';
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
  OrganizationRoleEntity,
  OrganizationRoleWithPermissions,
  PermissionEntity,
  UpdateCustomRoleInput,
} from '../../src/repositories/interfaces/organization/organization-rbac.repository.interface';
import {
  OrganizationMembershipService,
  OrganizationPermissionService,
  OrganizationRoleService,
} from '../../src/services/organization/organization-rbac.service';
import {
  createOrganizationRoleBodySchema,
  updateOrganizationRoleBodySchema,
} from '../../src/validators/organization/organization-rbac.validator';

const ORG_ID = '00000000-0000-4000-8000-000000000001';
const OTHER_ORG_ID = '00000000-0000-4000-8000-000000000002';
const OWNER_USER_ID = '00000000-0000-4000-8000-000000000010';
const MANAGER_USER_ID = '00000000-0000-4000-8000-000000000011';
const RECRUITER_USER_ID = '00000000-0000-4000-8000-000000000012';
const ADMIN_USER_ID = '00000000-0000-4000-8000-000000000013';

function createInMemoryRbacHarness() {
  let seq = 1;
  const nextId = () => `00000000-0000-4000-9000-${String(seq++).padStart(12, '0')}`;

  const permEntities: PermissionEntity[] = ORGANIZATION_PERMISSION_CATALOG.map((p) => ({
    id: `perm-${p.code}`,
    code: p.code,
    resource: p.resource,
    action: p.action,
    description: p.description,
  }));
  const permById = new Map(permEntities.map((p) => [p.id, p]));
  const permByCode = new Map(permEntities.map((p) => [p.code, p]));

  const roles: OrganizationRoleEntity[] = [];
  const rolePerms = new Map<string, Set<string>>();
  const memberships: Array<{
    id: string;
    organizationId: string;
    userId: string;
    roleId: string;
    status: 'ACTIVE' | 'REVOKED';
    joinedAt: Date;
    updatedAt: Date;
    revokedAt: Date | null;
    revokedBy: string | null;
  }> = [];
  const usersById = new Map<string, { name: string; email: string }>([
    [OWNER_USER_ID, { name: 'Alice Owner', email: 'alice@org.com' }],
    [MANAGER_USER_ID, { name: 'Bob Manager', email: 'bob@org.com' }],
    [RECRUITER_USER_ID, { name: 'Carol Recruiter', email: 'carol@org.com' }],
    [ADMIN_USER_ID, { name: 'Platform Admin', email: 'admin@smarthire.com' }],
  ]);
  const auditLogs: OrganizationAuditLogInput[] = [];
  const pendingInvitesByRole = new Map<string, number>();
  let failAuditWrite = false;

  const permissionRepo: IPermissionRepository = {
    findAll: async () => [...permEntities],
    findByCodes: async (codes) =>
      codes.map((c) => permByCode.get(c)).filter((p): p is PermissionEntity => Boolean(p)),
    findCodesByRoleId: async (roleId) =>
      Array.from(rolePerms.get(roleId) ?? [])
        .map((id) => permById.get(id)?.code)
        .filter((c): c is OrganizationPermissionCode => Boolean(c))
        .sort(),
  };

  const toRoleWithPerms = async (
    role: OrganizationRoleEntity,
  ): Promise<OrganizationRoleWithPermissions> => ({
    ...role,
    permissions: await permissionRepo.findCodesByRoleId(role.id),
  });

  const roleRepo: IOrganizationRoleRepository = {
    findByOrganizationId: async (orgId) =>
      Promise.all(roles.filter((r) => r.organizationId === orgId).map(toRoleWithPerms)),
    findById: async (orgId, roleId) => {
      const found = roles.find((r) => r.organizationId === orgId && r.id === roleId);
      return found ? toRoleWithPerms(found) : null;
    },
    findByNormalizedName: async (orgId, norm) =>
      roles.find((r) => r.organizationId === orgId && r.normalizedName === norm) ?? null,
    findBySystemRoleKey: async (orgId, key) =>
      roles.find((r) => r.organizationId === orgId && r.systemRoleKey === key) ?? null,
    createCustomRole: async (input: CreateCustomRoleInput) => {
      const now = new Date();
      const entity: OrganizationRoleEntity = {
        id: nextId(),
        organizationId: input.organizationId,
        name: input.name,
        normalizedName: input.normalizedName,
        description: input.description,
        systemRoleKey: null,
        isSystem: false,
        createdBy: input.createdBy,
        createdAt: now,
        updatedAt: now,
      };
      roles.push(entity);
      rolePerms.set(entity.id, new Set());
      return entity;
    },
    updateCustomRole: async (orgId, roleId, input: UpdateCustomRoleInput) => {
      const role = roles.find((r) => r.organizationId === orgId && r.id === roleId && !r.isSystem);
      if (!role) return null;
      if (input.name !== undefined) role.name = input.name;
      if (input.normalizedName !== undefined) role.normalizedName = input.normalizedName;
      if (input.description !== undefined) role.description = input.description;
      role.updatedAt = new Date();
      return { ...role };
    },
    deleteCustomRole: async (orgId, roleId) => {
      const idx = roles.findIndex(
        (r) => r.organizationId === orgId && r.id === roleId && !r.isSystem,
      );
      if (idx === -1) return false;
      roles.splice(idx, 1);
      rolePerms.delete(roleId);
      return true;
    },
    replaceRolePermissions: async (roleId, permissionIds) => {
      rolePerms.set(roleId, new Set(permissionIds));
    },
    ensureSystemRoles: async (orgId, ownerUserId) => {
      const out = {} as Record<OrganizationSystemRoleKey, OrganizationRoleEntity>;
      for (const key of ['OWNER', 'MANAGER', 'RECRUITER'] as const) {
        let existing = roles.find((r) => r.organizationId === orgId && r.systemRoleKey === key);
        if (!existing) {
          const now = new Date();
          existing = {
            id: nextId(),
            organizationId: orgId,
            name: key[0] + key.slice(1).toLowerCase(),
            normalizedName: key.toLowerCase(),
            description: `${key} role`,
            systemRoleKey: key,
            isSystem: true,
            createdBy: ownerUserId,
            createdAt: now,
            updatedAt: now,
          };
          roles.push(existing);
        }
        const ids = DEFAULT_SYSTEM_ROLE_PERMISSIONS[key]
          .map((code) => permByCode.get(code)?.id)
          .filter((id): id is string => Boolean(id));
        rolePerms.set(existing.id, new Set(ids));
        out[key] = existing;
      }
      return out;
    },
  };

  const toDetail = (m: (typeof memberships)[number]): OrganizationMembershipDetail => {
    const user = usersById.get(m.userId) ?? { name: 'User', email: 'user@org.com' };
    const role = roles.find((r) => r.id === m.roleId)!;
    return {
      ...m,
      userName: user.name,
      userEmail: user.email,
      roleName: role.name,
      roleSystemKey: role.systemRoleKey,
      roleIsSystem: role.isSystem,
    };
  };

  const membershipRepo: IOrganizationMembershipRepository = {
    findActiveByUserAndOrg: async (userId, orgId) => {
      const found = memberships.find(
        (m) => m.userId === userId && m.organizationId === orgId && m.status === 'ACTIVE',
      );
      return found ? toDetail(found) : null;
    },
    findById: async (orgId, membershipId) => {
      const found = memberships.find((m) => m.organizationId === orgId && m.id === membershipId);
      return found ? toDetail(found) : null;
    },
    findPage: async (query: FindOrganizationMembersQuery) => {
      const filtered = memberships
        .filter((m) => m.organizationId === query.organizationId)
        .filter((m) => (query.roleId ? m.roleId === query.roleId : true))
        .filter((m) => (query.status ? m.status === query.status : true))
        .map(toDetail)
        .filter((m) => {
          if (!query.search) return true;
          const q = query.search.toLowerCase();
          return m.userName.toLowerCase().includes(q) || m.userEmail.toLowerCase().includes(q);
        });
      const total = filtered.length;
      const totalPages = Math.max(1, Math.ceil(total / query.limit));
      const page = Math.min(Math.max(1, query.page), totalPages);
      const start = (page - 1) * query.limit;
      return {
        rows: filtered.slice(start, start + query.limit),
        pagination: { page, limit: query.limit, total, totalPages },
      };
    },
    createOrActivate: async (orgId, userId, roleId) => {
      const role = roles.find((r) => r.id === roleId);
      if (!role || role.organizationId !== orgId) {
        throw AppError.badRequest('Cross-org role');
      }
      let existing = memberships.find((m) => m.organizationId === orgId && m.userId === userId);
      if (existing) {
        existing.roleId = roleId;
        existing.status = 'ACTIVE';
        existing.revokedAt = null;
        existing.revokedBy = null;
        existing.updatedAt = new Date();
      } else {
        const now = new Date();
        existing = {
          id: nextId(),
          organizationId: orgId,
          userId,
          roleId,
          status: 'ACTIVE',
          joinedAt: now,
          updatedAt: now,
          revokedAt: null,
          revokedBy: null,
        };
        memberships.push(existing);
      }
      return toDetail(existing);
    },
    updateRole: async (orgId, membershipId, roleId) => {
      const found = memberships.find(
        (m) => m.organizationId === orgId && m.id === membershipId && m.status === 'ACTIVE',
      );
      if (!found) return null;
      found.roleId = roleId;
      found.updatedAt = new Date();
      return toDetail(found);
    },
    revoke: async (orgId, membershipId, revokedBy) => {
      const found = memberships.find(
        (m) => m.organizationId === orgId && m.id === membershipId && m.status === 'ACTIVE',
      );
      if (!found) return null;
      found.status = 'REVOKED';
      found.revokedAt = new Date();
      found.revokedBy = revokedBy;
      return toDetail(found);
    },
    countByRoleId: async (orgId, roleId) =>
      memberships.filter((m) => m.organizationId === orgId && m.roleId === roleId).length,
    countActiveWithManagementAuthority: async (orgId) =>
      memberships.filter((m) => {
        if (m.organizationId !== orgId || m.status !== 'ACTIVE') return false;
        const role = roles.find((r) => r.id === m.roleId);
        return role?.systemRoleKey === 'OWNER' || role?.systemRoleKey === 'MANAGER';
      }).length,
  };

  const auditLogRepo: IOrganizationAuditLogRepository = {
    record: async (entry) => {
      if (failAuditWrite) {
        throw new Error('Simulated audit log failure');
      }
      auditLogs.push(entry);
    },
  };

  const txManager: IOrganizationTransactionManager = {
    runInOrganizationTransaction: async (_orgId, work) => {
      const rolesSnap = roles.map((r) => ({ ...r }));
      const rolePermsSnap = new Map(
        Array.from(rolePerms.entries()).map(([k, v]) => [k, new Set(v)]),
      );
      const memSnap = memberships.map((m) => ({ ...m }));
      const auditSnap = [...auditLogs];
      try {
        return await work({
          roleRepository: roleRepo,
          permissionRepository: permissionRepo,
          membershipRepository: membershipRepo,
          auditLogRepository: auditLogRepo,
        });
      } catch (err) {
        roles.splice(0, roles.length, ...rolesSnap);
        rolePerms.clear();
        for (const [k, v] of rolePermsSnap) rolePerms.set(k, v);
        memberships.splice(0, memberships.length, ...memSnap);
        auditLogs.splice(0, auditLogs.length, ...auditSnap);
        throw err;
      }
    },
  };

  const inviteCounter: IOrganizationInvitationReferenceCounter = {
    countPendingByRoleId: async (_orgId, roleId) => pendingInvitesByRole.get(roleId) ?? 0,
  };

  return {
    roleRepo,
    permissionRepo,
    membershipRepo,
    auditLogs,
    pendingInvitesByRole,
    setFailAuditWrite: (v: boolean) => {
      failAuditWrite = v;
    },
    permissionService: new OrganizationPermissionService(membershipRepo, roleRepo, permissionRepo),
    roleService: new OrganizationRoleService(roleRepo, txManager, inviteCounter),
    membershipService: new OrganizationMembershipService(membershipRepo, txManager),
  };
}

describe('Organization RBAC', () => {
  it('enforces default role matrix with no owner-only permissions on MANAGER or RECRUITER', () => {
    for (const perm of DEFAULT_SYSTEM_ROLE_PERMISSIONS.MANAGER) {
      expect(OWNER_ONLY_PERMISSION_CODES.has(perm)).toBe(false);
    }
    for (const perm of DEFAULT_SYSTEM_ROLE_PERMISSIONS.RECRUITER) {
      expect(OWNER_ONLY_PERMISSION_CODES.has(perm)).toBe(false);
    }
    expect(DEFAULT_SYSTEM_ROLE_PERMISSIONS.OWNER.length).toBe(
      ORGANIZATION_PERMISSION_CATALOG.length,
    );
  });

  it('validates role schemas against unknown permissions, duplicates, and reserved names', () => {
    expect(
      createOrganizationRoleBodySchema.safeParse({
        name: 'Owner',
        permissions: ['job:view'],
      }).success,
    ).toBe(false);

    expect(
      createOrganizationRoleBodySchema.safeParse({
        name: 'Talent Partner',
        permissions: ['job:view', 'job:view'],
      }).success,
    ).toBe(false);

    expect(
      createOrganizationRoleBodySchema.safeParse({
        name: 'Talent Partner',
        permissions: ['platform:admin:all'],
      }).success,
    ).toBe(false);

    expect(updateOrganizationRoleBodySchema.safeParse({}).success).toBe(false);
  });

  it('supports custom role lifecycle, duplicate/reserved checks, invitation lock, and audit rollback', async () => {
    const h = createInMemoryRbacHarness();
    const orgRoles = await h.roleRepo.ensureSystemRoles(ORG_ID, OWNER_USER_ID);
    await h.membershipRepo.createOrActivate(ORG_ID, OWNER_USER_ID, orgRoles.OWNER.id);
    await h.membershipRepo.createOrActivate(ORG_ID, MANAGER_USER_ID, orgRoles.MANAGER.id);

    // Non-owner cannot create custom roles
    await expect(
      h.roleService.createRole(MANAGER_USER_ID, ORG_ID, {
        name: 'Sourcer',
        permissions: [ORGANIZATION_PERMISSION_CODES.JOB_VIEW],
      }),
    ).rejects.toMatchObject({ statusCode: 403 });

    // Owner cannot grant owner-only permissions to custom roles
    await expect(
      h.roleService.createRole(OWNER_USER_ID, ORG_ID, {
        name: 'Mini Owner',
        permissions: [ORGANIZATION_PERMISSION_CODES.ROLE_DELETE],
      }),
    ).rejects.toMatchObject({ statusCode: 403 });

    // Reserved name rejected even case-insensitively
    await expect(
      h.roleService.createRole(OWNER_USER_ID, ORG_ID, {
        name: '  manager  ',
        permissions: [ORGANIZATION_PERMISSION_CODES.JOB_VIEW],
      }),
    ).rejects.toMatchObject({ statusCode: 409 });

    // Valid custom role creation persists audit log
    const custom = await h.roleService.createRole(OWNER_USER_ID, ORG_ID, {
      name: 'Talent Acquisition Specialist',
      description: 'Screening specialist',
      permissions: [
        ORGANIZATION_PERMISSION_CODES.JOB_VIEW,
        ORGANIZATION_PERMISSION_CODES.APPLICATION_VIEW,
      ],
    });
    expect(h.auditLogs.at(-1)?.action).toBe('ORGANIZATION_ROLE_CREATED');

    // Duplicate normalized name rejected
    await expect(
      h.roleService.createRole(OWNER_USER_ID, ORG_ID, {
        name: 'talent acquisition   specialist',
        permissions: [ORGANIZATION_PERMISSION_CODES.JOB_VIEW],
      }),
    ).rejects.toMatchObject({ statusCode: 409 });

    // System role update/delete rejected
    await expect(
      h.roleService.updateRole(OWNER_USER_ID, ORG_ID, orgRoles.MANAGER.id, { name: 'Lead' }),
    ).rejects.toMatchObject({ statusCode: 403 });
    await expect(
      h.roleService.deleteRole(OWNER_USER_ID, ORG_ID, orgRoles.RECRUITER.id),
    ).rejects.toMatchObject({ statusCode: 403 });

    // Pending invitation blocks permission-changing update and deletion
    h.pendingInvitesByRole.set(custom.id, 1);
    await expect(
      h.roleService.updateRole(OWNER_USER_ID, ORG_ID, custom.id, {
        permissions: [ORGANIZATION_PERMISSION_CODES.JOB_VIEW],
      }),
    ).rejects.toMatchObject({ statusCode: 409 });
    await expect(h.roleService.deleteRole(OWNER_USER_ID, ORG_ID, custom.id)).rejects.toMatchObject({
      statusCode: 409,
    });

    h.pendingInvitesByRole.delete(custom.id);

    // Live permission resolution reflects updates immediately
    await h.membershipRepo.createOrActivate(ORG_ID, RECRUITER_USER_ID, custom.id);
    expect(
      await h.permissionService.hasPermission(
        RECRUITER_USER_ID,
        ORG_ID,
        ORGANIZATION_PERMISSION_CODES.JOB_CREATE,
      ),
    ).toBe(false);

    await h.roleService.updateRole(OWNER_USER_ID, ORG_ID, custom.id, {
      permissions: [
        ORGANIZATION_PERMISSION_CODES.JOB_VIEW,
        ORGANIZATION_PERMISSION_CODES.JOB_CREATE,
      ],
    });
    expect(
      await h.permissionService.hasPermission(
        RECRUITER_USER_ID,
        ORG_ID,
        ORGANIZATION_PERMISSION_CODES.JOB_CREATE,
      ),
    ).toBe(true);

    // Deleting assigned role is rejected
    await expect(h.roleService.deleteRole(OWNER_USER_ID, ORG_ID, custom.id)).rejects.toMatchObject({
      statusCode: 409,
    });

    // Transaction rollback when audit persistence fails
    h.setFailAuditWrite(true);
    await expect(
      h.roleService.createRole(OWNER_USER_ID, ORG_ID, {
        name: 'Rollback Role',
        permissions: [ORGANIZATION_PERMISSION_CODES.JOB_VIEW],
      }),
    ).rejects.toThrow('Simulated audit log failure');
    expect(await h.roleRepo.findByNormalizedName(ORG_ID, 'rollback role')).toBeNull();
  });

  it('enforces member protections, cross-org rejection, manager delegation, and platform ADMIN isolation', async () => {
    const h = createInMemoryRbacHarness();
    const orgRoles = await h.roleRepo.ensureSystemRoles(ORG_ID, OWNER_USER_ID);
    const otherOrgRoles = await h.roleRepo.ensureSystemRoles(OTHER_ORG_ID, OWNER_USER_ID);

    const ownerMem = await h.membershipRepo.createOrActivate(
      ORG_ID,
      OWNER_USER_ID,
      orgRoles.OWNER.id,
    );
    const managerMem = await h.membershipRepo.createOrActivate(
      ORG_ID,
      MANAGER_USER_ID,
      orgRoles.MANAGER.id,
    );
    const recruiterMem = await h.membershipRepo.createOrActivate(
      ORG_ID,
      RECRUITER_USER_ID,
      orgRoles.RECRUITER.id,
    );

    // Platform ADMIN without org membership is denied
    await expect(h.permissionService.getMembership(ADMIN_USER_ID, ORG_ID)).rejects.toMatchObject({
      statusCode: 403,
    });

    // Manager cannot assign OWNER or peer MANAGER, can assign RECRUITER
    expect(
      await h.permissionService.canAssignRole(MANAGER_USER_ID, ORG_ID, orgRoles.OWNER.id),
    ).toBe(false);
    expect(
      await h.permissionService.canAssignRole(MANAGER_USER_ID, ORG_ID, orgRoles.MANAGER.id),
    ).toBe(false);
    expect(
      await h.permissionService.canAssignRole(MANAGER_USER_ID, ORG_ID, orgRoles.RECRUITER.id),
    ).toBe(true);

    // Owner cannot modify self or assign OWNER role or cross-org role
    await expect(
      h.membershipService.updateMemberRole(OWNER_USER_ID, ORG_ID, ownerMem.id, orgRoles.MANAGER.id),
    ).rejects.toMatchObject({ statusCode: 403 });
    await expect(
      h.membershipService.updateMemberRole(
        OWNER_USER_ID,
        ORG_ID,
        recruiterMem.id,
        orgRoles.OWNER.id,
      ),
    ).rejects.toMatchObject({ statusCode: 403 });
    await expect(
      h.membershipService.updateMemberRole(
        OWNER_USER_ID,
        ORG_ID,
        recruiterMem.id,
        otherOrgRoles.RECRUITER.id,
      ),
    ).rejects.toMatchObject({ statusCode: 400 });

    // Revoking member removes live access immediately and records audit log
    const revoked = await h.membershipService.revokeMember(OWNER_USER_ID, ORG_ID, recruiterMem.id);
    expect(revoked.status).toBe('REVOKED');
    expect(h.auditLogs.at(-1)?.action).toBe('MEMBER_ACCESS_REVOKED');
    await expect(
      h.permissionService.getMembership(RECRUITER_USER_ID, ORG_ID),
    ).rejects.toMatchObject({ statusCode: 403 });

    // Manager role update recorded
    const demoted = await h.membershipService.updateMemberRole(
      OWNER_USER_ID,
      ORG_ID,
      managerMem.id,
      orgRoles.RECRUITER.id,
    );
    expect(demoted.role.systemRoleKey).toBe('RECRUITER');
    expect(h.auditLogs.at(-1)?.action).toBe('MEMBER_ROLE_UPDATED');
  });
});
