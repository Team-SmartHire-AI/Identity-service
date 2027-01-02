import type { Request, Response } from 'express';
import { HTTP_STATUS, RESPONSE_MESSAGES } from '../../constants/index';
import type {
  CreateOrganizationRoleDto,
  ListOrganizationMembersQueryDto,
  UpdateOrganizationMemberRoleDto,
  UpdateOrganizationRoleDto,
} from '../../dtos/organization/organization-rbac.dto';
import { AppError } from '../../errors/app.error';
import type {
  IOrganizationMembershipService,
  IOrganizationPermissionService,
  IOrganizationRoleService,
} from '../../services/interfaces/organization/organization-rbac.service.interface';
import { sendSuccess } from '../../utils/api-response';

function getActorUserId(res: Response): string {
  const user = res.locals['authenticatedUser'] as { id?: string } | undefined;
  if (!user?.id) {
    throw AppError.unauthorized(RESPONSE_MESSAGES.AUTHENTICATION_REQUIRED);
  }
  return user.id;
}

export class OrganizationPermissionController {
  constructor(private readonly permissionService: IOrganizationPermissionService) {}

  public getPermissionCatalog = async (_req: Request, res: Response): Promise<void> => {
    const data = await this.permissionService.getPermissionCatalog();
    sendSuccess(res, HTTP_STATUS.OK, RESPONSE_MESSAGES.ORGANIZATION_PERMISSIONS_RETRIEVED, data);
  };

  public getMyPermissions = async (req: Request, res: Response): Promise<void> => {
    const userId = getActorUserId(res);
    const organizationId = req.params['organizationId'] as string;
    const data = await this.permissionService.getMyPermissions(userId, organizationId);
    sendSuccess(res, HTTP_STATUS.OK, RESPONSE_MESSAGES.ORGANIZATION_PERMISSIONS_RETRIEVED, data);
  };
}

export class OrganizationRoleController {
  constructor(private readonly roleService: IOrganizationRoleService) {}

  public listRoles = async (req: Request, res: Response): Promise<void> => {
    const organizationId = req.params['organizationId'] as string;
    const roles = await this.roleService.listRoles(organizationId);
    sendSuccess(res, HTTP_STATUS.OK, RESPONSE_MESSAGES.ORGANIZATION_ROLES_RETRIEVED, { roles });
  };

  public getAssignableRoles = async (req: Request, res: Response): Promise<void> => {
    const userId = getActorUserId(res);
    const organizationId = req.params['organizationId'] as string;
    const roles = await this.roleService.getAssignableRoles(userId, organizationId);
    sendSuccess(res, HTTP_STATUS.OK, RESPONSE_MESSAGES.ORGANIZATION_ROLES_RETRIEVED, { roles });
  };

  public getRoleById = async (req: Request, res: Response): Promise<void> => {
    const organizationId = req.params['organizationId'] as string;
    const roleId = req.params['roleId'] as string;
    const role = await this.roleService.getRoleById(organizationId, roleId);
    sendSuccess(res, HTTP_STATUS.OK, RESPONSE_MESSAGES.ORGANIZATION_ROLE_RETRIEVED, { role });
  };

  public createRole = async (req: Request, res: Response): Promise<void> => {
    const userId = getActorUserId(res);
    const organizationId = req.params['organizationId'] as string;
    const body = req.body as CreateOrganizationRoleDto;
    const role = await this.roleService.createRole(userId, organizationId, body);
    sendSuccess(res, HTTP_STATUS.CREATED, RESPONSE_MESSAGES.ORGANIZATION_ROLE_CREATED, { role });
  };

  public updateRole = async (req: Request, res: Response): Promise<void> => {
    const userId = getActorUserId(res);
    const organizationId = req.params['organizationId'] as string;
    const roleId = req.params['roleId'] as string;
    const body = req.body as UpdateOrganizationRoleDto;
    const role = await this.roleService.updateRole(userId, organizationId, roleId, body);
    sendSuccess(res, HTTP_STATUS.OK, RESPONSE_MESSAGES.ORGANIZATION_ROLE_UPDATED, { role });
  };

  public deleteRole = async (req: Request, res: Response): Promise<void> => {
    const userId = getActorUserId(res);
    const organizationId = req.params['organizationId'] as string;
    const roleId = req.params['roleId'] as string;
    await this.roleService.deleteRole(userId, organizationId, roleId);
    sendSuccess(res, HTTP_STATUS.OK, RESPONSE_MESSAGES.ORGANIZATION_ROLE_DELETED, {});
  };
}

export class OrganizationMembershipController {
  constructor(private readonly membershipService: IOrganizationMembershipService) {}

  public listMembers = async (req: Request, res: Response): Promise<void> => {
    const organizationId = req.params['organizationId'] as string;
    const query = (res.locals['validatedQuery'] ?? {}) as ListOrganizationMembersQueryDto;
    const data = await this.membershipService.listMembers(organizationId, query);
    sendSuccess(res, HTTP_STATUS.OK, RESPONSE_MESSAGES.ORGANIZATION_MEMBERS_RETRIEVED, data);
  };

  public getMemberById = async (req: Request, res: Response): Promise<void> => {
    const organizationId = req.params['organizationId'] as string;
    const membershipId = req.params['membershipId'] as string;
    const member = await this.membershipService.getMemberById(organizationId, membershipId);
    sendSuccess(res, HTTP_STATUS.OK, RESPONSE_MESSAGES.ORGANIZATION_MEMBER_RETRIEVED, { member });
  };

  public updateMemberRole = async (req: Request, res: Response): Promise<void> => {
    const userId = getActorUserId(res);
    const organizationId = req.params['organizationId'] as string;
    const membershipId = req.params['membershipId'] as string;
    const body = req.body as UpdateOrganizationMemberRoleDto;
    const member = await this.membershipService.updateMemberRole(
      userId,
      organizationId,
      membershipId,
      body.roleId,
    );
    sendSuccess(res, HTTP_STATUS.OK, RESPONSE_MESSAGES.ORGANIZATION_MEMBER_ROLE_UPDATED, {
      member,
    });
  };

  public revokeMember = async (req: Request, res: Response): Promise<void> => {
    const userId = getActorUserId(res);
    const organizationId = req.params['organizationId'] as string;
    const membershipId = req.params['membershipId'] as string;
    const member = await this.membershipService.revokeMember(userId, organizationId, membershipId);
    sendSuccess(res, HTTP_STATUS.OK, RESPONSE_MESSAGES.ORGANIZATION_MEMBER_REVOKED, { member });
  };
}
