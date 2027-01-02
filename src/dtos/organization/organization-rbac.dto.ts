import type {
  OrganizationAuditAction,
  OrganizationAuditTargetType,
  OrganizationMembershipStatus,
  OrganizationPermissionCode,
  OrganizationSystemRoleKey,
} from '../../constants/organization-rbac.constants';

export interface PermissionDto {
  code: OrganizationPermissionCode;
  resource: string;
  action: string;
  description: string;
  assignableToCustomRoles: boolean;
  ownerOnly: boolean;
}

export interface PermissionGroupDto {
  resource: string;
  permissions: PermissionDto[];
}

export interface OrganizationPermissionCatalogResponseDto {
  permissions: PermissionDto[];
  grouped: PermissionGroupDto[];
}

export interface OrganizationRoleDto {
  id: string;
  organizationId: string;
  name: string;
  description: string | null;
  systemRoleKey: OrganizationSystemRoleKey | null;
  isSystem: boolean;
  permissions: OrganizationPermissionCode[];
  createdBy: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface CreateOrganizationRoleDto {
  name: string;
  description?: string | null;
  permissions: OrganizationPermissionCode[];
}

export interface UpdateOrganizationRoleDto {
  name?: string;
  description?: string | null;
  permissions?: OrganizationPermissionCode[];
}

export interface OrganizationMemberRoleSummaryDto {
  id: string;
  name: string;
  systemRoleKey: OrganizationSystemRoleKey | null;
  isSystem: boolean;
}

export interface OrganizationMemberDto {
  id: string;
  organizationId: string;
  userId: string;
  name: string;
  email: string;
  status: OrganizationMembershipStatus;
  role: OrganizationMemberRoleSummaryDto;
  joinedAt: Date;
  updatedAt: Date;
  revokedAt: Date | null;
  revokedBy: string | null;
}

export interface OrganizationMembersPaginationDto {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface OrganizationMembersListResponseDto {
  members: OrganizationMemberDto[];
  pagination: OrganizationMembersPaginationDto;
}

export interface ListOrganizationMembersQueryDto {
  page?: number;
  limit?: number;
  search?: string;
  roleId?: string;
  status?: OrganizationMembershipStatus;
}

export interface UpdateOrganizationMemberRoleDto {
  roleId: string;
}

export interface OrganizationMyPermissionsResponseDto {
  organizationId: string;
  membershipId: string;
  role: OrganizationMemberRoleSummaryDto;
  permissions: OrganizationPermissionCode[];
}

export interface OrganizationAuditLogInput {
  organizationId: string;
  performedBy: string | null;
  targetType: OrganizationAuditTargetType;
  targetId: string;
  action: OrganizationAuditAction;
  oldValues: Record<string, unknown> | null;
  newValues: Record<string, unknown> | null;
}
