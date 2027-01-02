export const ORGANIZATION_SYSTEM_ROLE_KEYS = ['OWNER', 'MANAGER', 'RECRUITER'] as const;
export type OrganizationSystemRoleKey = (typeof ORGANIZATION_SYSTEM_ROLE_KEYS)[number];

export const ORGANIZATION_MEMBERSHIP_STATUSES = ['ACTIVE', 'REVOKED'] as const;
export type OrganizationMembershipStatus = (typeof ORGANIZATION_MEMBERSHIP_STATUSES)[number];

export const ORGANIZATION_AUDIT_ACTIONS = [
  'ORGANIZATION_ROLE_CREATED',
  'ORGANIZATION_ROLE_UPDATED',
  'ORGANIZATION_ROLE_DELETED',
  'MEMBER_ROLE_UPDATED',
  'MEMBER_ACCESS_REVOKED',
] as const;
export type OrganizationAuditAction = (typeof ORGANIZATION_AUDIT_ACTIONS)[number];

export const ORGANIZATION_AUDIT_TARGET_TYPES = [
  'ORGANIZATION_ROLE',
  'ORGANIZATION_MEMBERSHIP',
] as const;
export type OrganizationAuditTargetType = (typeof ORGANIZATION_AUDIT_TARGET_TYPES)[number];

export const ORGANIZATION_PERMISSION_CODES = {
  // Organization profile
  PROFILE_VIEW: 'organization:profile:view',
  PROFILE_UPDATE: 'organization:profile:update',

  // Team members
  MEMBER_VIEW: 'organization:member:view',
  MEMBER_ROLE_UPDATE: 'organization:member:role:update',
  MEMBER_REVOKE: 'organization:member:revoke',

  // Organization roles
  ROLE_VIEW: 'organization:role:view',
  ROLE_CREATE: 'organization:role:create',
  ROLE_UPDATE: 'organization:role:update',
  ROLE_DELETE: 'organization:role:delete',

  // Invitations
  INVITATION_VIEW: 'organization:invitation:view',
  INVITATION_CREATE: 'organization:invitation:create',
  INVITATION_RESEND: 'organization:invitation:resend',
  INVITATION_REVOKE: 'organization:invitation:revoke',

  // Jobs
  JOB_VIEW: 'job:view',
  JOB_CREATE: 'job:create',
  JOB_UPDATE: 'job:update',
  JOB_CLOSE: 'job:close',

  // Applications
  APPLICATION_VIEW: 'application:view',
  APPLICATION_MANAGE: 'application:manage',

  // Interviews
  INTERVIEW_VIEW: 'interview:view',
  INTERVIEW_CREATE: 'interview:create',
  INTERVIEW_UPDATE: 'interview:update',
  INTERVIEW_CANCEL: 'interview:cancel',
} as const;

export type OrganizationPermissionCode =
  (typeof ORGANIZATION_PERMISSION_CODES)[keyof typeof ORGANIZATION_PERMISSION_CODES];

export interface PermissionCatalogEntry {
  code: OrganizationPermissionCode;
  resource: string;
  action: string;
  description: string;
  assignableToCustomRoles: boolean;
  ownerOnly: boolean;
}

export const ORGANIZATION_PERMISSION_CATALOG: readonly PermissionCatalogEntry[] = [
  // Organization profile
  {
    code: ORGANIZATION_PERMISSION_CODES.PROFILE_VIEW,
    resource: 'organization:profile',
    action: 'view',
    description: 'View organization profile details',
    assignableToCustomRoles: true,
    ownerOnly: false,
  },
  {
    code: ORGANIZATION_PERMISSION_CODES.PROFILE_UPDATE,
    resource: 'organization:profile',
    action: 'update',
    description: 'Edit organization profile details',
    assignableToCustomRoles: true,
    ownerOnly: false,
  },

  // Team members
  {
    code: ORGANIZATION_PERMISSION_CODES.MEMBER_VIEW,
    resource: 'organization:member',
    action: 'view',
    description: 'View organization team members',
    assignableToCustomRoles: true,
    ownerOnly: false,
  },
  {
    code: ORGANIZATION_PERMISSION_CODES.MEMBER_ROLE_UPDATE,
    resource: 'organization:member',
    action: 'role:update',
    description: 'Update roles assigned to organization members',
    assignableToCustomRoles: false,
    ownerOnly: true,
  },
  {
    code: ORGANIZATION_PERMISSION_CODES.MEMBER_REVOKE,
    resource: 'organization:member',
    action: 'revoke',
    description: 'Revoke access for organization members',
    assignableToCustomRoles: false,
    ownerOnly: true,
  },

  // Organization roles
  {
    code: ORGANIZATION_PERMISSION_CODES.ROLE_VIEW,
    resource: 'organization:role',
    action: 'view',
    description: 'View organization roles and their permissions',
    assignableToCustomRoles: true,
    ownerOnly: false,
  },
  {
    code: ORGANIZATION_PERMISSION_CODES.ROLE_CREATE,
    resource: 'organization:role',
    action: 'create',
    description: 'Create custom organization roles',
    assignableToCustomRoles: false,
    ownerOnly: true,
  },
  {
    code: ORGANIZATION_PERMISSION_CODES.ROLE_UPDATE,
    resource: 'organization:role',
    action: 'update',
    description: 'Update custom organization roles and permissions',
    assignableToCustomRoles: false,
    ownerOnly: true,
  },
  {
    code: ORGANIZATION_PERMISSION_CODES.ROLE_DELETE,
    resource: 'organization:role',
    action: 'delete',
    description: 'Delete unused custom organization roles',
    assignableToCustomRoles: false,
    ownerOnly: true,
  },

  // Invitations
  {
    code: ORGANIZATION_PERMISSION_CODES.INVITATION_VIEW,
    resource: 'organization:invitation',
    action: 'view',
    description: 'View organization invitations',
    assignableToCustomRoles: true,
    ownerOnly: false,
  },
  {
    code: ORGANIZATION_PERMISSION_CODES.INVITATION_CREATE,
    resource: 'organization:invitation',
    action: 'create',
    description: 'Invite new members to the organization',
    assignableToCustomRoles: true,
    ownerOnly: false,
  },
  {
    code: ORGANIZATION_PERMISSION_CODES.INVITATION_RESEND,
    resource: 'organization:invitation',
    action: 'resend',
    description: 'Resend pending organization invitations',
    assignableToCustomRoles: true,
    ownerOnly: false,
  },
  {
    code: ORGANIZATION_PERMISSION_CODES.INVITATION_REVOKE,
    resource: 'organization:invitation',
    action: 'revoke',
    description: 'Revoke pending organization invitations',
    assignableToCustomRoles: true,
    ownerOnly: false,
  },

  // Jobs
  {
    code: ORGANIZATION_PERMISSION_CODES.JOB_VIEW,
    resource: 'job',
    action: 'view',
    description: 'View organization job postings',
    assignableToCustomRoles: true,
    ownerOnly: false,
  },
  {
    code: ORGANIZATION_PERMISSION_CODES.JOB_CREATE,
    resource: 'job',
    action: 'create',
    description: 'Create new job postings',
    assignableToCustomRoles: true,
    ownerOnly: false,
  },
  {
    code: ORGANIZATION_PERMISSION_CODES.JOB_UPDATE,
    resource: 'job',
    action: 'update',
    description: 'Edit existing job postings',
    assignableToCustomRoles: true,
    ownerOnly: false,
  },
  {
    code: ORGANIZATION_PERMISSION_CODES.JOB_CLOSE,
    resource: 'job',
    action: 'close',
    description: 'Close active job postings',
    assignableToCustomRoles: true,
    ownerOnly: false,
  },

  // Applications
  {
    code: ORGANIZATION_PERMISSION_CODES.APPLICATION_VIEW,
    resource: 'application',
    action: 'view',
    description: 'View candidate applications',
    assignableToCustomRoles: true,
    ownerOnly: false,
  },
  {
    code: ORGANIZATION_PERMISSION_CODES.APPLICATION_MANAGE,
    resource: 'application',
    action: 'manage',
    description: 'Review and update candidate applications',
    assignableToCustomRoles: true,
    ownerOnly: false,
  },

  // Interviews
  {
    code: ORGANIZATION_PERMISSION_CODES.INTERVIEW_VIEW,
    resource: 'interview',
    action: 'view',
    description: 'View scheduled interviews',
    assignableToCustomRoles: true,
    ownerOnly: false,
  },
  {
    code: ORGANIZATION_PERMISSION_CODES.INTERVIEW_CREATE,
    resource: 'interview',
    action: 'create',
    description: 'Schedule candidate interviews',
    assignableToCustomRoles: true,
    ownerOnly: false,
  },
  {
    code: ORGANIZATION_PERMISSION_CODES.INTERVIEW_UPDATE,
    resource: 'interview',
    action: 'update',
    description: 'Reschedule or update interviews',
    assignableToCustomRoles: true,
    ownerOnly: false,
  },
  {
    code: ORGANIZATION_PERMISSION_CODES.INTERVIEW_CANCEL,
    resource: 'interview',
    action: 'cancel',
    description: 'Cancel scheduled interviews',
    assignableToCustomRoles: true,
    ownerOnly: false,
  },
] as const;

export const ALL_ORGANIZATION_PERMISSION_CODES: readonly OrganizationPermissionCode[] =
  ORGANIZATION_PERMISSION_CATALOG.map((entry) => entry.code);

export const OWNER_ONLY_PERMISSION_CODES: ReadonlySet<OrganizationPermissionCode> = new Set(
  ORGANIZATION_PERMISSION_CATALOG.filter((entry) => entry.ownerOnly).map((entry) => entry.code),
);

export const CUSTOM_ROLE_ASSIGNABLE_PERMISSION_CODES: ReadonlySet<OrganizationPermissionCode> =
  new Set(
    ORGANIZATION_PERMISSION_CATALOG.filter((entry) => entry.assignableToCustomRoles).map(
      (entry) => entry.code,
    ),
  );

export const PERMISSION_CATALOG_BY_CODE: ReadonlyMap<string, PermissionCatalogEntry> = new Map(
  ORGANIZATION_PERMISSION_CATALOG.map((entry) => [entry.code, entry]),
);

export const SYSTEM_ROLE_DISPLAY_NAMES: Record<OrganizationSystemRoleKey, string> = {
  OWNER: 'Owner',
  MANAGER: 'Manager',
  RECRUITER: 'Recruiter',
};

export const SYSTEM_ROLE_DESCRIPTIONS: Record<OrganizationSystemRoleKey, string> = {
  OWNER: 'Full administrative control over the organization, roles, team, and hiring operations.',
  MANAGER:
    'Manages organization profile, team visibility, recruiter invitations, and hiring workflows.',
  RECRUITER: 'Accesses organization profile and performs permitted recruitment operations.',
};

export const RESERVED_ORGANIZATION_ROLE_NAMES: ReadonlySet<string> = new Set([
  'owner',
  'manager',
  'recruiter',
  'admin',
  'superadmin',
  'super admin',
  'platform admin',
]);

export const DEFAULT_SYSTEM_ROLE_PERMISSIONS: Record<
  OrganizationSystemRoleKey,
  readonly OrganizationPermissionCode[]
> = {
  OWNER: ALL_ORGANIZATION_PERMISSION_CODES,
  MANAGER: [
    ORGANIZATION_PERMISSION_CODES.PROFILE_VIEW,
    ORGANIZATION_PERMISSION_CODES.PROFILE_UPDATE,
    ORGANIZATION_PERMISSION_CODES.MEMBER_VIEW,
    ORGANIZATION_PERMISSION_CODES.ROLE_VIEW,
    ORGANIZATION_PERMISSION_CODES.INVITATION_VIEW,
    ORGANIZATION_PERMISSION_CODES.INVITATION_CREATE,
    ORGANIZATION_PERMISSION_CODES.INVITATION_RESEND,
    ORGANIZATION_PERMISSION_CODES.INVITATION_REVOKE,
    ORGANIZATION_PERMISSION_CODES.JOB_VIEW,
    ORGANIZATION_PERMISSION_CODES.JOB_CREATE,
    ORGANIZATION_PERMISSION_CODES.JOB_UPDATE,
    ORGANIZATION_PERMISSION_CODES.JOB_CLOSE,
    ORGANIZATION_PERMISSION_CODES.APPLICATION_VIEW,
    ORGANIZATION_PERMISSION_CODES.APPLICATION_MANAGE,
    ORGANIZATION_PERMISSION_CODES.INTERVIEW_VIEW,
    ORGANIZATION_PERMISSION_CODES.INTERVIEW_CREATE,
    ORGANIZATION_PERMISSION_CODES.INTERVIEW_UPDATE,
    ORGANIZATION_PERMISSION_CODES.INTERVIEW_CANCEL,
  ],
  RECRUITER: [
    ORGANIZATION_PERMISSION_CODES.PROFILE_VIEW,
    ORGANIZATION_PERMISSION_CODES.JOB_VIEW,
    ORGANIZATION_PERMISSION_CODES.JOB_CREATE,
    ORGANIZATION_PERMISSION_CODES.JOB_UPDATE,
    ORGANIZATION_PERMISSION_CODES.APPLICATION_VIEW,
    ORGANIZATION_PERMISSION_CODES.APPLICATION_MANAGE,
    ORGANIZATION_PERMISSION_CODES.INTERVIEW_VIEW,
    ORGANIZATION_PERMISSION_CODES.INTERVIEW_CREATE,
    ORGANIZATION_PERMISSION_CODES.INTERVIEW_UPDATE,
  ],
};

export const MANAGEMENT_AUTHORITY_SYSTEM_ROLE_KEYS: ReadonlySet<OrganizationSystemRoleKey> =
  new Set(['OWNER', 'MANAGER']);

export function normalizeOrganizationRoleName(name: string): string {
  return name.trim().replace(/\s+/g, ' ').toLowerCase();
}
