import type {
  OrganizationMembershipStatus,
  OrganizationPermissionCode,
  OrganizationSystemRoleKey,
} from '../../../constants/organization-rbac.constants';
import type {
  OrganizationAuditLogInput,
  OrganizationMembersPaginationDto,
} from '../../../dtos/organization/organization-rbac.dto';

export interface PermissionEntity {
  id: string;
  code: OrganizationPermissionCode;
  resource: string;
  action: string;
  description: string | null;
}

export interface OrganizationRoleEntity {
  id: string;
  organizationId: string;
  name: string;
  normalizedName: string;
  description: string | null;
  systemRoleKey: OrganizationSystemRoleKey | null;
  isSystem: boolean;
  createdBy: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface OrganizationRoleWithPermissions extends OrganizationRoleEntity {
  permissions: OrganizationPermissionCode[];
}

export interface OrganizationMembershipEntity {
  id: string;
  organizationId: string;
  userId: string;
  roleId: string;
  status: OrganizationMembershipStatus;
  joinedAt: Date;
  updatedAt: Date;
  revokedAt: Date | null;
  revokedBy: string | null;
}

export interface OrganizationMembershipDetail extends OrganizationMembershipEntity {
  userName: string;
  userEmail: string;
  roleName: string;
  roleSystemKey: OrganizationSystemRoleKey | null;
  roleIsSystem: boolean;
}

export interface FindOrganizationMembersQuery {
  organizationId: string;
  page: number;
  limit: number;
  search?: string;
  roleId?: string;
  status?: OrganizationMembershipStatus;
}

export interface OrganizationMembersPage {
  rows: OrganizationMembershipDetail[];
  pagination: OrganizationMembersPaginationDto;
}

export interface CreateCustomRoleInput {
  organizationId: string;
  name: string;
  normalizedName: string;
  description: string | null;
  createdBy: string;
}

export interface UpdateCustomRoleInput {
  name?: string;
  normalizedName?: string;
  description?: string | null;
}

export interface IOrganizationRoleRepository {
  findByOrganizationId(organizationId: string): Promise<OrganizationRoleWithPermissions[]>;
  findById(organizationId: string, roleId: string): Promise<OrganizationRoleWithPermissions | null>;
  findByNormalizedName(
    organizationId: string,
    normalizedName: string,
  ): Promise<OrganizationRoleEntity | null>;
  findBySystemRoleKey(
    organizationId: string,
    systemRoleKey: OrganizationSystemRoleKey,
  ): Promise<OrganizationRoleEntity | null>;
  createCustomRole(input: CreateCustomRoleInput): Promise<OrganizationRoleEntity>;
  updateCustomRole(
    organizationId: string,
    roleId: string,
    input: UpdateCustomRoleInput,
  ): Promise<OrganizationRoleEntity | null>;
  deleteCustomRole(organizationId: string, roleId: string): Promise<boolean>;
  replaceRolePermissions(roleId: string, permissionIds: string[]): Promise<void>;
  ensureSystemRoles(
    organizationId: string,
    ownerUserId: string,
  ): Promise<Record<OrganizationSystemRoleKey, OrganizationRoleEntity>>;
}

export interface IPermissionRepository {
  findAll(): Promise<PermissionEntity[]>;
  findByCodes(codes: readonly OrganizationPermissionCode[]): Promise<PermissionEntity[]>;
  findCodesByRoleId(roleId: string): Promise<OrganizationPermissionCode[]>;
}

export interface IOrganizationMembershipRepository {
  findActiveByUserAndOrg(
    userId: string,
    organizationId: string,
  ): Promise<OrganizationMembershipDetail | null>;
  findById(
    organizationId: string,
    membershipId: string,
  ): Promise<OrganizationMembershipDetail | null>;
  findPage(query: FindOrganizationMembersQuery): Promise<OrganizationMembersPage>;
  createOrActivate(
    organizationId: string,
    userId: string,
    roleId: string,
  ): Promise<OrganizationMembershipDetail>;
  updateRole(
    organizationId: string,
    membershipId: string,
    roleId: string,
  ): Promise<OrganizationMembershipDetail | null>;
  revoke(
    organizationId: string,
    membershipId: string,
    revokedBy: string,
  ): Promise<OrganizationMembershipDetail | null>;
  countByRoleId(organizationId: string, roleId: string): Promise<number>;
  countActiveWithManagementAuthority(organizationId: string): Promise<number>;
}

export interface IOrganizationAuditLogRepository {
  record(entry: OrganizationAuditLogInput): Promise<void>;
}

/**
 * Optional hook implemented by the Invitation Service once organization_invitations lands.
 * Defaults to 0 pending invitations when not yet wired.
 */
export interface IOrganizationInvitationReferenceCounter {
  countPendingByRoleId(organizationId: string, roleId: string): Promise<number>;
}

export interface OrganizationTransactionRepositories {
  roleRepository: IOrganizationRoleRepository;
  permissionRepository: IPermissionRepository;
  membershipRepository: IOrganizationMembershipRepository;
  auditLogRepository: IOrganizationAuditLogRepository;
}

export interface IOrganizationTransactionManager {
  runInOrganizationTransaction<T>(
    organizationId: string,
    work: (repos: OrganizationTransactionRepositories) => Promise<T>,
  ): Promise<T>;
}
