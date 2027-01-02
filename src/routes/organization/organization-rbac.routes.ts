import { Router, type RequestHandler } from 'express';
import { API_ROUTES, ORGANIZATION_PERMISSION_CODES } from '../../constants/index';
import type {
  OrganizationMembershipController,
  OrganizationPermissionController,
  OrganizationRoleController,
} from '../../controllers/organization/organization-rbac.controller';
import {
  requireOrganizationMembership,
  requireOrganizationOwner,
  requireOrganizationPermission,
} from '../../middlewares/organization-rbac.middleware';
import { validate } from '../../middlewares/validate.middleware';
import type { IOrganizationPermissionService } from '../../services/interfaces/organization/organization-rbac.service.interface';
import {
  createOrganizationRoleBodySchema,
  listOrganizationMembersQuerySchema,
  organizationIdParamsSchema,
  organizationMembershipParamsSchema,
  organizationRoleParamsSchema,
  updateOrganizationMemberRoleBodySchema,
  updateOrganizationRoleBodySchema,
} from '../../validators/organization/organization-rbac.validator';

export interface OrganizationRbacRouterDependencies {
  authGuard: RequestHandler;
  permissionService: IOrganizationPermissionService;
  permissionController: OrganizationPermissionController;
  roleController: OrganizationRoleController;
  membershipController: OrganizationMembershipController;
}

export function createOrganizationRbacRouter(deps: OrganizationRbacRouterDependencies): Router {
  const router = Router();
  router.use(deps.authGuard);

  const memberGuard = requireOrganizationMembership(deps.permissionService);
  const ownerGuard = requireOrganizationOwner(deps.permissionService);
  const roleViewGuard = requireOrganizationPermission(
    deps.permissionService,
    ORGANIZATION_PERMISSION_CODES.ROLE_VIEW,
  );
  const memberViewGuard = requireOrganizationPermission(
    deps.permissionService,
    ORGANIZATION_PERMISSION_CODES.MEMBER_VIEW,
  );

  // Permissions
  router.get(
    API_ROUTES.ORG_PERMISSIONS,
    validate({ params: organizationIdParamsSchema }),
    memberGuard,
    deps.permissionController.getPermissionCatalog,
  );
  router.get(
    API_ROUTES.ORG_MY_PERMISSIONS,
    validate({ params: organizationIdParamsSchema }),
    memberGuard,
    deps.permissionController.getMyPermissions,
  );

  // Roles — static /roles/assignable MUST be registered before dynamic /roles/:roleId
  router.get(
    API_ROUTES.ORG_ROLES_ASSIGNABLE,
    validate({ params: organizationIdParamsSchema }),
    memberGuard,
    deps.roleController.getAssignableRoles,
  );
  router.get(
    API_ROUTES.ORG_ROLES,
    validate({ params: organizationIdParamsSchema }),
    roleViewGuard,
    deps.roleController.listRoles,
  );
  router.get(
    API_ROUTES.ORG_ROLE_BY_ID,
    validate({ params: organizationRoleParamsSchema }),
    roleViewGuard,
    deps.roleController.getRoleById,
  );
  router.post(
    API_ROUTES.ORG_ROLES,
    validate({ params: organizationIdParamsSchema, body: createOrganizationRoleBodySchema }),
    ownerGuard,
    deps.roleController.createRole,
  );
  router.patch(
    API_ROUTES.ORG_ROLE_BY_ID,
    validate({ params: organizationRoleParamsSchema, body: updateOrganizationRoleBodySchema }),
    ownerGuard,
    deps.roleController.updateRole,
  );
  router.delete(
    API_ROUTES.ORG_ROLE_BY_ID,
    validate({ params: organizationRoleParamsSchema }),
    ownerGuard,
    deps.roleController.deleteRole,
  );

  // Members
  router.get(
    API_ROUTES.ORG_MEMBERS,
    validate({ params: organizationIdParamsSchema, query: listOrganizationMembersQuerySchema }),
    memberViewGuard,
    deps.membershipController.listMembers,
  );
  router.get(
    API_ROUTES.ORG_MEMBER_BY_ID,
    validate({ params: organizationMembershipParamsSchema }),
    memberViewGuard,
    deps.membershipController.getMemberById,
  );
  router.patch(
    API_ROUTES.ORG_MEMBER_ROLE,
    validate({
      params: organizationMembershipParamsSchema,
      body: updateOrganizationMemberRoleBodySchema,
    }),
    ownerGuard,
    deps.membershipController.updateMemberRole,
  );
  router.delete(
    API_ROUTES.ORG_MEMBER_BY_ID,
    validate({ params: organizationMembershipParamsSchema }),
    ownerGuard,
    deps.membershipController.revokeMember,
  );

  return router;
}
