import type { OrganizationPermissionCode } from '../../../constants/organization-rbac.constants';
import type {
  CreateOrganizationRoleDto,
  ListOrganizationMembersQueryDto,
  OrganizationMemberDto,
  OrganizationMembersListResponseDto,
  OrganizationMyPermissionsResponseDto,
  OrganizationPermissionCatalogResponseDto,
  OrganizationRoleDto,
  UpdateOrganizationRoleDto,
} from '../../../dtos/organization/organization-rbac.dto';
import type { OrganizationMembershipDetail } from '../../../repositories/interfaces/organization/organization-rbac.repository.interface';

export interface IOrganizationPermissionService {
  getPermissionCatalog(): Promise<OrganizationPermissionCatalogResponseDto>;
  getMembership(userId: string, organizationId: string): Promise<OrganizationMembershipDetail>;
  getEffectivePermissions(
    userId: string,
    organizationId: string,
  ): Promise<OrganizationPermissionCode[]>;
  getMyPermissions(
    userId: string,
    organizationId: string,
  ): Promise<OrganizationMyPermissionsResponseDto>;
  hasPermission(
    userId: string,
    organizationId: string,
    permission: OrganizationPermissionCode,
  ): Promise<boolean>;
  requirePermission(
    userId: string,
    organizationId: string,
    permission: OrganizationPermissionCode,
  ): Promise<OrganizationMembershipDetail>;
  requireOwner(userId: string, organizationId: string): Promise<OrganizationMembershipDetail>;
  canAssignRole(
    actorUserId: string,
    organizationId: string,
    targetRoleId: string,
  ): Promise<boolean>;
}

export interface IOrganizationRoleService {
  listRoles(organizationId: string): Promise<OrganizationRoleDto[]>;
  getAssignableRoles(actorUserId: string, organizationId: string): Promise<OrganizationRoleDto[]>;
  getRoleById(organizationId: string, roleId: string): Promise<OrganizationRoleDto>;
  createRole(
    actorUserId: string,
    organizationId: string,
    input: CreateOrganizationRoleDto,
  ): Promise<OrganizationRoleDto>;
  updateRole(
    actorUserId: string,
    organizationId: string,
    roleId: string,
    input: UpdateOrganizationRoleDto,
  ): Promise<OrganizationRoleDto>;
  deleteRole(actorUserId: string, organizationId: string, roleId: string): Promise<void>;
}

export interface IOrganizationMembershipService {
  listMembers(
    organizationId: string,
    query: ListOrganizationMembersQueryDto,
  ): Promise<OrganizationMembersListResponseDto>;
  getMemberById(organizationId: string, membershipId: string): Promise<OrganizationMemberDto>;
  updateMemberRole(
    actorUserId: string,
    organizationId: string,
    membershipId: string,
    roleId: string,
  ): Promise<OrganizationMemberDto>;
  revokeMember(
    actorUserId: string,
    organizationId: string,
    membershipId: string,
  ): Promise<OrganizationMemberDto>;
  /**
   * Reusable helper for the Invitation Service when an invitation is accepted.
   */
  activateMembershipForInvitation(
    actorUserId: string,
    organizationId: string,
    inviteeUserId: string,
    roleId: string,
  ): Promise<OrganizationMemberDto>;
}
