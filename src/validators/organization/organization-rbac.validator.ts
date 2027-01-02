import { z } from 'zod';
import {
  ALL_ORGANIZATION_PERMISSION_CODES,
  ORGANIZATION_MEMBERSHIP_STATUSES,
  RESERVED_ORGANIZATION_ROLE_NAMES,
  VALIDATION_MESSAGES,
  normalizeOrganizationRoleName,
  type OrganizationPermissionCode,
} from '../../constants/index';

const permissionCodeSet = new Set<string>(ALL_ORGANIZATION_PERMISSION_CODES);

const permissionCodesArraySchema = z
  .array(
    z.string().refine((code) => permissionCodeSet.has(code), {
      message: VALIDATION_MESSAGES.ORG_ROLE_PERMISSION_INVALID,
    }),
  )
  .transform((codes) => codes as OrganizationPermissionCode[])
  .refine((codes) => new Set(codes).size === codes.length, {
    message: VALIDATION_MESSAGES.ORG_ROLE_PERMISSIONS_DUPLICATE,
  });

const roleNameSchema = z
  .string({ error: VALIDATION_MESSAGES.ORG_ROLE_NAME_REQUIRED })
  .transform((value) => value.trim().replace(/\s+/g, ' '))
  .refine((value) => value.length >= 2 && value.length <= 100, {
    message: VALIDATION_MESSAGES.ORG_ROLE_NAME_LENGTH,
  })
  .refine((value) => !RESERVED_ORGANIZATION_ROLE_NAMES.has(normalizeOrganizationRoleName(value)), {
    message: 'Custom roles cannot use a reserved system role name',
  });

const roleDescriptionSchema = z
  .string()
  .trim()
  .max(500, { message: VALIDATION_MESSAGES.ORG_ROLE_DESCRIPTION_LENGTH })
  .nullable()
  .optional();

export const organizationIdParamsSchema = z.object({
  organizationId: z.string().uuid(VALIDATION_MESSAGES.ORG_ID_INVALID),
});

export const organizationRoleParamsSchema = z.object({
  organizationId: z.string().uuid(VALIDATION_MESSAGES.ORG_ID_INVALID),
  roleId: z.string().uuid(VALIDATION_MESSAGES.ORG_ROLE_ID_INVALID),
});

export const organizationMembershipParamsSchema = z.object({
  organizationId: z.string().uuid(VALIDATION_MESSAGES.ORG_ID_INVALID),
  membershipId: z.string().uuid(VALIDATION_MESSAGES.ORG_MEMBERSHIP_ID_INVALID),
});

export const createOrganizationRoleBodySchema = z
  .object({
    name: roleNameSchema,
    description: roleDescriptionSchema,
    permissions: permissionCodesArraySchema,
  })
  .strict();

export const updateOrganizationRoleBodySchema = z
  .object({
    name: roleNameSchema.optional(),
    description: roleDescriptionSchema,
    permissions: permissionCodesArraySchema.optional(),
  })
  .strict()
  .refine(
    (payload) =>
      payload.name !== undefined ||
      payload.description !== undefined ||
      payload.permissions !== undefined,
    { message: VALIDATION_MESSAGES.ORG_ROLE_UPDATE_EMPTY },
  );

export const listOrganizationMembersQuerySchema = z.object({
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(100).optional().default(20),
  search: z.string().trim().max(100).optional(),
  roleId: z.string().uuid(VALIDATION_MESSAGES.ORG_ROLE_ID_INVALID).optional(),
  status: z.enum(ORGANIZATION_MEMBERSHIP_STATUSES).optional(),
});

export const updateOrganizationMemberRoleBodySchema = z
  .object({
    roleId: z.string().uuid(VALIDATION_MESSAGES.ORG_ROLE_ID_INVALID),
  })
  .strict();
