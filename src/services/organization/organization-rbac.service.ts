import {
  CUSTOM_ROLE_ASSIGNABLE_PERMISSION_CODES,
  MANAGEMENT_AUTHORITY_SYSTEM_ROLE_KEYS,
  ORGANIZATION_PERMISSION_CODES,
  PERMISSION_CATALOG_BY_CODE,
  RESERVED_ORGANIZATION_ROLE_NAMES,
  normalizeOrganizationRoleName,
  type OrganizationPermissionCode,
} from '../../constants/organization-rbac.constants';
import { RESPONSE_MESSAGES } from '../../constants/messages.constants';
import type {
  CreateOrganizationRoleDto,
  ListOrganizationMembersQueryDto,
  OrganizationMemberDto,
  OrganizationMembersListResponseDto,
  OrganizationMyPermissionsResponseDto,
  OrganizationPermissionCatalogResponseDto,
  OrganizationRoleDto,
  PermissionDto,
  PermissionGroupDto,
  UpdateOrganizationRoleDto,
} from '../../dtos/organization/organization-rbac.dto';
import { AppError } from '../../errors/app.error';
import type {
  IOrganizationInvitationReferenceCounter,
  IOrganizationMembershipRepository,
  IOrganizationRoleRepository,
  IOrganizationTransactionManager,
  IPermissionRepository,
  OrganizationMembershipDetail,
  OrganizationRoleWithPermissions,
} from '../../repositories/interfaces/organization/organization-rbac.repository.interface';
import type {
  IOrganizationMembershipService,
  IOrganizationPermissionService,
  IOrganizationRoleService,
} from '../interfaces/organization/organization-rbac.service.interface';

const DEFAULT_PAGE = 1;
const DEFAULT_LIMIT = 20;

function toRoleDto(role: OrganizationRoleWithPermissions): OrganizationRoleDto {
  return {
    id: role.id,
    organizationId: role.organizationId,
    name: role.name,
    description: role.description,
    systemRoleKey: role.systemRoleKey,
    isSystem: role.isSystem,
    permissions: role.permissions,
    createdBy: role.createdBy,
    createdAt: role.createdAt,
    updatedAt: role.updatedAt,
  };
}

function toMemberDto(member: OrganizationMembershipDetail): OrganizationMemberDto {
  return {
    id: member.id,
    organizationId: member.organizationId,
    userId: member.userId,
    name: member.userName,
    email: member.userEmail,
    status: member.status,
    role: {
      id: member.roleId,
      name: member.roleName,
      systemRoleKey: member.roleSystemKey,
      isSystem: member.roleIsSystem,
    },
    joinedAt: member.joinedAt,
    updatedAt: member.updatedAt,
    revokedAt: member.revokedAt,
    revokedBy: member.revokedBy,
  };
}

function isManagementAuthorityRole(systemRoleKey: string | null): boolean {
  return (
    systemRoleKey !== null && MANAGEMENT_AUTHORITY_SYSTEM_ROLE_KEYS.has(systemRoleKey as never)
  );
}

function arraysHaveSameElements(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) return false;
  const setA = new Set(a);
  return b.every((item) => setA.has(item));
}

function validateCustomRoleName(rawName: string): { name: string; normalizedName: string } {
  const name = rawName.trim().replace(/\s+/g, ' ');
  const normalizedName = normalizeOrganizationRoleName(name);
  if (RESERVED_ORGANIZATION_ROLE_NAMES.has(normalizedName)) {
    throw AppError.conflict(RESPONSE_MESSAGES.ORGANIZATION_ROLE_NAME_RESERVED);
  }
  return { name, normalizedName };
}

function validateCustomRolePermissions(codes: readonly OrganizationPermissionCode[]): void {
  for (const code of codes) {
    if (!CUSTOM_ROLE_ASSIGNABLE_PERMISSION_CODES.has(code)) {
      throw AppError.forbidden(RESPONSE_MESSAGES.ORGANIZATION_PERMISSION_DELEGATION_DENIED);
    }
  }
}

export class OrganizationPermissionService implements IOrganizationPermissionService {
  constructor(
    private readonly membershipRepository: IOrganizationMembershipRepository,
    private readonly roleRepository: IOrganizationRoleRepository,
    private readonly permissionRepository: IPermissionRepository,
  ) {}

  async getPermissionCatalog(): Promise<OrganizationPermissionCatalogResponseDto> {
    const rows = await this.permissionRepository.findAll();
    const permissions: PermissionDto[] = rows.map((row) => {
      const meta = PERMISSION_CATALOG_BY_CODE.get(row.code);
      return {
        code: row.code,
        resource: row.resource,
        action: row.action,
        description: row.description ?? meta?.description ?? '',
        assignableToCustomRoles: meta?.assignableToCustomRoles ?? false,
        ownerOnly: meta?.ownerOnly ?? true,
      };
    });

    const groupedMap = new Map<string, PermissionDto[]>();
    for (const perm of permissions) {
      const bucket = groupedMap.get(perm.resource) ?? [];
      bucket.push(perm);
      groupedMap.set(perm.resource, bucket);
    }

    const grouped: PermissionGroupDto[] = Array.from(groupedMap.entries()).map(
      ([resource, items]) => ({
        resource,
        permissions: items,
      }),
    );

    return { permissions, grouped };
  }

  async getMembership(
    userId: string,
    organizationId: string,
  ): Promise<OrganizationMembershipDetail> {
    const membership = await this.membershipRepository.findActiveByUserAndOrg(
      userId,
      organizationId,
    );
    if (!membership) {
      throw AppError.forbidden(RESPONSE_MESSAGES.ORGANIZATION_ACCESS_DENIED);
    }
    return membership;
  }

  async getEffectivePermissions(
    userId: string,
    organizationId: string,
  ): Promise<OrganizationPermissionCode[]> {
    const membership = await this.getMembership(userId, organizationId);
    return this.permissionRepository.findCodesByRoleId(membership.roleId);
  }

  async getMyPermissions(
    userId: string,
    organizationId: string,
  ): Promise<OrganizationMyPermissionsResponseDto> {
    const membership = await this.getMembership(userId, organizationId);
    const permissions = await this.permissionRepository.findCodesByRoleId(membership.roleId);
    return {
      organizationId,
      membershipId: membership.id,
      role: {
        id: membership.roleId,
        name: membership.roleName,
        systemRoleKey: membership.roleSystemKey,
        isSystem: membership.roleIsSystem,
      },
      permissions,
    };
  }

  async hasPermission(
    userId: string,
    organizationId: string,
    permission: OrganizationPermissionCode,
  ): Promise<boolean> {
    const membership = await this.membershipRepository.findActiveByUserAndOrg(
      userId,
      organizationId,
    );
    if (!membership) {
      return false;
    }
    const permissions = await this.permissionRepository.findCodesByRoleId(membership.roleId);
    return permissions.includes(permission);
  }

  async requirePermission(
    userId: string,
    organizationId: string,
    permission: OrganizationPermissionCode,
  ): Promise<OrganizationMembershipDetail> {
    const membership = await this.getMembership(userId, organizationId);
    const permissions = await this.permissionRepository.findCodesByRoleId(membership.roleId);
    if (!permissions.includes(permission)) {
      throw AppError.forbidden(RESPONSE_MESSAGES.ORGANIZATION_PERMISSION_DENIED);
    }
    return membership;
  }

  async requireOwner(
    userId: string,
    organizationId: string,
  ): Promise<OrganizationMembershipDetail> {
    const membership = await this.getMembership(userId, organizationId);
    if (membership.roleSystemKey !== 'OWNER') {
      throw AppError.forbidden(RESPONSE_MESSAGES.ORGANIZATION_OWNER_REQUIRED);
    }
    return membership;
  }

  async canAssignRole(
    actorUserId: string,
    organizationId: string,
    targetRoleId: string,
  ): Promise<boolean> {
    const actor = await this.membershipRepository.findActiveByUserAndOrg(
      actorUserId,
      organizationId,
    );
    if (!actor) {
      return false;
    }

    const targetRole = await this.roleRepository.findById(organizationId, targetRoleId);
    if (!targetRole || targetRole.systemRoleKey === 'OWNER') {
      return false;
    }

    if (actor.roleSystemKey === 'OWNER') {
      return true;
    }

    const actorPermissions = await this.permissionRepository.findCodesByRoleId(actor.roleId);
    const canInviteOrManage =
      actorPermissions.includes(ORGANIZATION_PERMISSION_CODES.INVITATION_CREATE) ||
      actorPermissions.includes(ORGANIZATION_PERMISSION_CODES.MEMBER_ROLE_UPDATE);
    if (!canInviteOrManage) {
      return false;
    }

    // Managers cannot assign peer MANAGER roles or roles with permissions exceeding their own.
    if (actor.roleSystemKey === 'MANAGER' && targetRole.systemRoleKey === 'MANAGER') {
      return false;
    }

    const actorPermSet = new Set(actorPermissions);
    return targetRole.permissions.every(
      (code) => actorPermSet.has(code) && CUSTOM_ROLE_ASSIGNABLE_PERMISSION_CODES.has(code),
    );
  }
}

export class OrganizationRoleService implements IOrganizationRoleService {
  constructor(
    private readonly roleRepository: IOrganizationRoleRepository,
    private readonly txManager: IOrganizationTransactionManager,
    private readonly invitationReferenceCounter: IOrganizationInvitationReferenceCounter,
  ) {}

  async listRoles(organizationId: string): Promise<OrganizationRoleDto[]> {
    const roles = await this.roleRepository.findByOrganizationId(organizationId);
    return roles.map(toRoleDto);
  }

  async getAssignableRoles(
    actorUserId: string,
    organizationId: string,
  ): Promise<OrganizationRoleDto[]> {
    return this.txManager.runInOrganizationTransaction(organizationId, async (repos) => {
      const actor = await repos.membershipRepository.findActiveByUserAndOrg(
        actorUserId,
        organizationId,
      );
      if (!actor) {
        throw AppError.forbidden(RESPONSE_MESSAGES.ORGANIZATION_ACCESS_DENIED);
      }
      const actorPermissions = await repos.permissionRepository.findCodesByRoleId(actor.roleId);
      const actorPermSet = new Set(actorPermissions);
      const roles = await repos.roleRepository.findByOrganizationId(organizationId);

      const assignable = roles.filter((role) => {
        if (role.systemRoleKey === 'OWNER') return false;
        if (actor.roleSystemKey === 'OWNER') return true;
        if (actor.roleSystemKey === 'MANAGER' && role.systemRoleKey === 'MANAGER') return false;
        return role.permissions.every(
          (code) => actorPermSet.has(code) && CUSTOM_ROLE_ASSIGNABLE_PERMISSION_CODES.has(code),
        );
      });

      return assignable.map(toRoleDto);
    });
  }

  async getRoleById(organizationId: string, roleId: string): Promise<OrganizationRoleDto> {
    const role = await this.roleRepository.findById(organizationId, roleId);
    if (!role) {
      throw AppError.notFound(RESPONSE_MESSAGES.ORGANIZATION_ROLE_NOT_FOUND);
    }
    return toRoleDto(role);
  }

  async createRole(
    actorUserId: string,
    organizationId: string,
    input: CreateOrganizationRoleDto,
  ): Promise<OrganizationRoleDto> {
    const { name, normalizedName } = validateCustomRoleName(input.name);
    validateCustomRolePermissions(input.permissions);
    const description = input.description?.trim() || null;

    return this.txManager.runInOrganizationTransaction(organizationId, async (repos) => {
      const actor = await repos.membershipRepository.findActiveByUserAndOrg(
        actorUserId,
        organizationId,
      );
      if (!actor || actor.roleSystemKey !== 'OWNER') {
        throw AppError.forbidden(RESPONSE_MESSAGES.ORGANIZATION_OWNER_REQUIRED);
      }

      const duplicate = await repos.roleRepository.findByNormalizedName(
        organizationId,
        normalizedName,
      );
      if (duplicate) {
        throw AppError.conflict(RESPONSE_MESSAGES.ORGANIZATION_ROLE_NAME_EXISTS);
      }

      const permissionRows = await repos.permissionRepository.findByCodes(input.permissions);
      if (permissionRows.length !== input.permissions.length) {
        throw AppError.badRequest(RESPONSE_MESSAGES.ORGANIZATION_PERMISSION_DELEGATION_DENIED);
      }

      const created = await repos.roleRepository.createCustomRole({
        organizationId,
        name,
        normalizedName,
        description,
        createdBy: actorUserId,
      });

      await repos.roleRepository.replaceRolePermissions(
        created.id,
        permissionRows.map((p) => p.id),
      );

      await repos.auditLogRepository.record({
        organizationId,
        performedBy: actorUserId,
        targetType: 'ORGANIZATION_ROLE',
        targetId: created.id,
        action: 'ORGANIZATION_ROLE_CREATED',
        oldValues: null,
        newValues: {
          name: created.name,
          description: created.description,
          permissions: input.permissions,
        },
      });

      const withPerms = await repos.roleRepository.findById(organizationId, created.id);
      if (!withPerms) {
        throw AppError.internal('Failed to load created organization role');
      }
      return toRoleDto(withPerms);
    });
  }

  async updateRole(
    actorUserId: string,
    organizationId: string,
    roleId: string,
    input: UpdateOrganizationRoleDto,
  ): Promise<OrganizationRoleDto> {
    const validatedName = input.name !== undefined ? validateCustomRoleName(input.name) : undefined;
    if (input.permissions !== undefined) {
      validateCustomRolePermissions(input.permissions);
    }

    return this.txManager.runInOrganizationTransaction(organizationId, async (repos) => {
      const actor = await repos.membershipRepository.findActiveByUserAndOrg(
        actorUserId,
        organizationId,
      );
      if (!actor || actor.roleSystemKey !== 'OWNER') {
        throw AppError.forbidden(RESPONSE_MESSAGES.ORGANIZATION_OWNER_REQUIRED);
      }

      const existing = await repos.roleRepository.findById(organizationId, roleId);
      if (!existing) {
        throw AppError.notFound(RESPONSE_MESSAGES.ORGANIZATION_ROLE_NOT_FOUND);
      }
      if (existing.isSystem) {
        throw AppError.forbidden(RESPONSE_MESSAGES.ORGANIZATION_SYSTEM_ROLE_IMMUTABLE);
      }

      if (validatedName && validatedName.normalizedName !== existing.normalizedName) {
        const duplicate = await repos.roleRepository.findByNormalizedName(
          organizationId,
          validatedName.normalizedName,
        );
        if (duplicate && duplicate.id !== existing.id) {
          throw AppError.conflict(RESPONSE_MESSAGES.ORGANIZATION_ROLE_NAME_EXISTS);
        }
      }

      const permissionsChanged =
        input.permissions !== undefined &&
        !arraysHaveSameElements(existing.permissions, input.permissions);

      if (permissionsChanged) {
        const pendingInvitations = await this.invitationReferenceCounter.countPendingByRoleId(
          organizationId,
          roleId,
        );
        if (pendingInvitations > 0) {
          throw AppError.conflict(
            RESPONSE_MESSAGES.ORGANIZATION_ROLE_PERMISSION_UPDATE_BLOCKED_BY_INVITATIONS,
          );
        }
      }

      const nextDescription =
        input.description === undefined ? undefined : input.description?.trim() || null;

      await repos.roleRepository.updateCustomRole(organizationId, roleId, {
        ...(validatedName
          ? { name: validatedName.name, normalizedName: validatedName.normalizedName }
          : {}),
        ...(nextDescription !== undefined ? { description: nextDescription } : {}),
      });

      if (permissionsChanged && input.permissions !== undefined) {
        const permissionRows = await repos.permissionRepository.findByCodes(input.permissions);
        if (permissionRows.length !== input.permissions.length) {
          throw AppError.badRequest(RESPONSE_MESSAGES.ORGANIZATION_PERMISSION_DELEGATION_DENIED);
        }
        await repos.roleRepository.replaceRolePermissions(
          roleId,
          permissionRows.map((p) => p.id),
        );
      }

      const updated = await repos.roleRepository.findById(organizationId, roleId);
      if (!updated) {
        throw AppError.notFound(RESPONSE_MESSAGES.ORGANIZATION_ROLE_NOT_FOUND);
      }

      await repos.auditLogRepository.record({
        organizationId,
        performedBy: actorUserId,
        targetType: 'ORGANIZATION_ROLE',
        targetId: roleId,
        action: 'ORGANIZATION_ROLE_UPDATED',
        oldValues: {
          name: existing.name,
          description: existing.description,
          permissions: existing.permissions,
        },
        newValues: {
          name: updated.name,
          description: updated.description,
          permissions: updated.permissions,
        },
      });

      return toRoleDto(updated);
    });
  }

  async deleteRole(actorUserId: string, organizationId: string, roleId: string): Promise<void> {
    await this.txManager.runInOrganizationTransaction(organizationId, async (repos) => {
      const actor = await repos.membershipRepository.findActiveByUserAndOrg(
        actorUserId,
        organizationId,
      );
      if (!actor || actor.roleSystemKey !== 'OWNER') {
        throw AppError.forbidden(RESPONSE_MESSAGES.ORGANIZATION_OWNER_REQUIRED);
      }

      const existing = await repos.roleRepository.findById(organizationId, roleId);
      if (!existing) {
        throw AppError.notFound(RESPONSE_MESSAGES.ORGANIZATION_ROLE_NOT_FOUND);
      }
      if (existing.isSystem) {
        throw AppError.forbidden(RESPONSE_MESSAGES.ORGANIZATION_SYSTEM_ROLE_IMMUTABLE);
      }

      const memberCount = await repos.membershipRepository.countByRoleId(organizationId, roleId);
      const pendingInvites = await this.invitationReferenceCounter.countPendingByRoleId(
        organizationId,
        roleId,
      );
      if (memberCount > 0 || pendingInvites > 0) {
        throw AppError.conflict(RESPONSE_MESSAGES.ORGANIZATION_ROLE_IN_USE);
      }

      const deleted = await repos.roleRepository.deleteCustomRole(organizationId, roleId);
      if (!deleted) {
        throw AppError.notFound(RESPONSE_MESSAGES.ORGANIZATION_ROLE_NOT_FOUND);
      }

      await repos.auditLogRepository.record({
        organizationId,
        performedBy: actorUserId,
        targetType: 'ORGANIZATION_ROLE',
        targetId: roleId,
        action: 'ORGANIZATION_ROLE_DELETED',
        oldValues: {
          name: existing.name,
          description: existing.description,
          permissions: existing.permissions,
        },
        newValues: null,
      });
    });
  }
}

export class OrganizationMembershipService implements IOrganizationMembershipService {
  constructor(
    private readonly membershipRepository: IOrganizationMembershipRepository,
    private readonly txManager: IOrganizationTransactionManager,
  ) {}

  async listMembers(
    organizationId: string,
    query: ListOrganizationMembersQueryDto,
  ): Promise<OrganizationMembersListResponseDto> {
    const page = await this.membershipRepository.findPage({
      organizationId,
      page: query.page ?? DEFAULT_PAGE,
      limit: query.limit ?? DEFAULT_LIMIT,
      search: query.search?.trim() || undefined,
      roleId: query.roleId,
      status: query.status,
    });

    return {
      members: page.rows.map(toMemberDto),
      pagination: page.pagination,
    };
  }

  async getMemberById(
    organizationId: string,
    membershipId: string,
  ): Promise<OrganizationMemberDto> {
    const member = await this.membershipRepository.findById(organizationId, membershipId);
    if (!member) {
      throw AppError.notFound(RESPONSE_MESSAGES.ORGANIZATION_MEMBER_NOT_FOUND);
    }
    return toMemberDto(member);
  }

  async updateMemberRole(
    actorUserId: string,
    organizationId: string,
    membershipId: string,
    roleId: string,
  ): Promise<OrganizationMemberDto> {
    return this.txManager.runInOrganizationTransaction(organizationId, async (repos) => {
      const actor = await repos.membershipRepository.findActiveByUserAndOrg(
        actorUserId,
        organizationId,
      );
      if (!actor || actor.roleSystemKey !== 'OWNER') {
        throw AppError.forbidden(RESPONSE_MESSAGES.ORGANIZATION_OWNER_REQUIRED);
      }

      const target = await repos.membershipRepository.findById(organizationId, membershipId);
      if (!target) {
        throw AppError.notFound(RESPONSE_MESSAGES.ORGANIZATION_MEMBER_NOT_FOUND);
      }
      if (target.status !== 'ACTIVE') {
        throw AppError.conflict(RESPONSE_MESSAGES.ORGANIZATION_MEMBER_ALREADY_REVOKED);
      }
      if (target.userId === actorUserId) {
        throw AppError.forbidden(RESPONSE_MESSAGES.ORGANIZATION_CANNOT_MODIFY_SELF);
      }
      if (target.roleSystemKey === 'OWNER') {
        throw AppError.forbidden(RESPONSE_MESSAGES.ORGANIZATION_CANNOT_MODIFY_OWNER);
      }

      const targetRole = await repos.roleRepository.findById(organizationId, roleId);
      if (!targetRole) {
        throw AppError.badRequest(RESPONSE_MESSAGES.ORGANIZATION_CROSS_TENANT_ROLE);
      }
      if (targetRole.systemRoleKey === 'OWNER') {
        throw AppError.forbidden(RESPONSE_MESSAGES.ORGANIZATION_OWNER_ROLE_NOT_ASSIGNABLE);
      }

      const losingManagement =
        isManagementAuthorityRole(target.roleSystemKey) &&
        !isManagementAuthorityRole(targetRole.systemRoleKey);
      if (losingManagement) {
        const mgmtCount =
          await repos.membershipRepository.countActiveWithManagementAuthority(organizationId);
        if (mgmtCount <= 1) {
          throw AppError.conflict(RESPONSE_MESSAGES.ORGANIZATION_LAST_MANAGER_REQUIRED);
        }
      }

      const updated = await repos.membershipRepository.updateRole(
        organizationId,
        membershipId,
        targetRole.id,
      );
      if (!updated) {
        throw AppError.notFound(RESPONSE_MESSAGES.ORGANIZATION_MEMBER_NOT_FOUND);
      }

      await repos.auditLogRepository.record({
        organizationId,
        performedBy: actorUserId,
        targetType: 'ORGANIZATION_MEMBERSHIP',
        targetId: membershipId,
        action: 'MEMBER_ROLE_UPDATED',
        oldValues: {
          roleId: target.roleId,
          roleName: target.roleName,
          systemRoleKey: target.roleSystemKey,
        },
        newValues: {
          roleId: updated.roleId,
          roleName: updated.roleName,
          systemRoleKey: updated.roleSystemKey,
        },
      });

      return toMemberDto(updated);
    });
  }

  async revokeMember(
    actorUserId: string,
    organizationId: string,
    membershipId: string,
  ): Promise<OrganizationMemberDto> {
    return this.txManager.runInOrganizationTransaction(organizationId, async (repos) => {
      const actor = await repos.membershipRepository.findActiveByUserAndOrg(
        actorUserId,
        organizationId,
      );
      if (!actor || actor.roleSystemKey !== 'OWNER') {
        throw AppError.forbidden(RESPONSE_MESSAGES.ORGANIZATION_OWNER_REQUIRED);
      }

      const target = await repos.membershipRepository.findById(organizationId, membershipId);
      if (!target) {
        throw AppError.notFound(RESPONSE_MESSAGES.ORGANIZATION_MEMBER_NOT_FOUND);
      }
      if (target.status !== 'ACTIVE') {
        throw AppError.conflict(RESPONSE_MESSAGES.ORGANIZATION_MEMBER_ALREADY_REVOKED);
      }
      if (target.userId === actorUserId) {
        throw AppError.forbidden(RESPONSE_MESSAGES.ORGANIZATION_CANNOT_MODIFY_SELF);
      }
      if (target.roleSystemKey === 'OWNER') {
        throw AppError.forbidden(RESPONSE_MESSAGES.ORGANIZATION_CANNOT_MODIFY_OWNER);
      }

      if (isManagementAuthorityRole(target.roleSystemKey)) {
        const mgmtCount =
          await repos.membershipRepository.countActiveWithManagementAuthority(organizationId);
        if (mgmtCount <= 1) {
          throw AppError.conflict(RESPONSE_MESSAGES.ORGANIZATION_LAST_MANAGER_REQUIRED);
        }
      }

      const revoked = await repos.membershipRepository.revoke(
        organizationId,
        membershipId,
        actorUserId,
      );
      if (!revoked) {
        throw AppError.conflict(RESPONSE_MESSAGES.ORGANIZATION_MEMBER_ALREADY_REVOKED);
      }

      await repos.auditLogRepository.record({
        organizationId,
        performedBy: actorUserId,
        targetType: 'ORGANIZATION_MEMBERSHIP',
        targetId: membershipId,
        action: 'MEMBER_ACCESS_REVOKED',
        oldValues: {
          status: target.status,
          roleId: target.roleId,
          roleName: target.roleName,
        },
        newValues: {
          status: revoked.status,
          revokedAt: revoked.revokedAt?.toISOString() ?? null,
          revokedBy: revoked.revokedBy,
        },
      });

      return toMemberDto(revoked);
    });
  }

  async activateMembershipForInvitation(
    actorUserId: string,
    organizationId: string,
    inviteeUserId: string,
    roleId: string,
  ): Promise<OrganizationMemberDto> {
    return this.txManager.runInOrganizationTransaction(organizationId, async (repos) => {
      const targetRole = await repos.roleRepository.findById(organizationId, roleId);
      if (!targetRole) {
        throw AppError.badRequest(RESPONSE_MESSAGES.ORGANIZATION_CROSS_TENANT_ROLE);
      }
      if (targetRole.systemRoleKey === 'OWNER') {
        throw AppError.forbidden(RESPONSE_MESSAGES.ORGANIZATION_OWNER_ROLE_NOT_ASSIGNABLE);
      }

      const activated = await repos.membershipRepository.createOrActivate(
        organizationId,
        inviteeUserId,
        targetRole.id,
      );

      await repos.auditLogRepository.record({
        organizationId,
        performedBy: actorUserId,
        targetType: 'ORGANIZATION_MEMBERSHIP',
        targetId: activated.id,
        action: 'MEMBER_ROLE_UPDATED',
        oldValues: null,
        newValues: {
          status: activated.status,
          roleId: activated.roleId,
          roleName: activated.roleName,
        },
      });

      return toMemberDto(activated);
    });
  }
}
