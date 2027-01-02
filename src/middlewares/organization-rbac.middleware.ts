import type { RequestHandler } from 'express';
import { z } from 'zod';
import { RESPONSE_MESSAGES, type OrganizationPermissionCode } from '../constants/index';
import { AppError } from '../errors/app.error';
import { AuthMapper } from '../mappers/auth.mapper';
import type { IRefreshTokenRepository } from '../repositories/interfaces/refresh-token.repository.interface';
import type { IUserRepository } from '../repositories/interfaces/user.repository.interface';
import type { IOrganizationPermissionService } from '../services/interfaces/organization/organization-rbac.service.interface';
import type { ITokenService } from '../services/interfaces/token.service.interface';

export function requireAuthenticatedOrgUser(
  tokens: Pick<ITokenService, 'verifyAccessToken'>,
  users: Pick<IUserRepository, 'findById'>,
  sessions: Pick<IRefreshTokenRepository, 'findById'>,
): RequestHandler {
  return async (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    const bearer = /^Bearer ([^\s]+)$/i.exec(req.get('authorization') ?? '');
    if (!bearer) {
      throw AppError.unauthorized(RESPONSE_MESSAGES.AUTHENTICATION_REQUIRED);
    }

    const claims = tokens.verifyAccessToken(bearer[1]);
    if (!claims || !z.uuid().safeParse(claims.sub).success) {
      throw AppError.unauthorized(RESPONSE_MESSAGES.AUTHENTICATION_REQUIRED);
    }

    const user = await users.findById(claims.sub);
    if (!user || user.tokenVersion !== claims.tokenVersion) {
      throw AppError.unauthorized(RESPONSE_MESSAGES.SESSION_EXPIRED);
    }

    if (user.status !== 'ACTIVE') {
      throw AppError.forbidden(RESPONSE_MESSAGES.ACCOUNT_INACTIVE);
    }

    if (claims.sessionId !== undefined) {
      const sessionId = z.uuid().safeParse(claims.sessionId);
      if (!sessionId.success) {
        throw AppError.unauthorized(RESPONSE_MESSAGES.SESSION_EXPIRED);
      }

      const session = await sessions.findById(sessionId.data);
      if (
        !session ||
        session.userId !== user.id ||
        session.revokedAt ||
        session.expiresAt.getTime() <= Date.now()
      ) {
        throw AppError.unauthorized(RESPONSE_MESSAGES.SESSION_EXPIRED);
      }
    }

    res.locals['authenticatedUser'] = AuthMapper.toUserDto(user);
    next();
  };
}

function getAuthenticatedUserId(res: Parameters<RequestHandler>[1]): string {
  const user = res.locals['authenticatedUser'] as { id?: string } | undefined;
  if (!user?.id) {
    throw AppError.unauthorized(RESPONSE_MESSAGES.AUTHENTICATION_REQUIRED);
  }
  return user.id;
}

function getOrganizationIdParam(req: Parameters<RequestHandler>[0]): string {
  const raw = req.params['organizationId'];
  const parsed = z.uuid().safeParse(raw);
  if (!parsed.success) {
    throw AppError.badRequest(RESPONSE_MESSAGES.BAD_REQUEST);
  }
  return parsed.data;
}

export function requireOrganizationMembership(
  permissionService: IOrganizationPermissionService,
): RequestHandler {
  return async (req, res, next) => {
    const userId = getAuthenticatedUserId(res);
    const organizationId = getOrganizationIdParam(req);
    const membership = await permissionService.getMembership(userId, organizationId);
    res.locals['organizationMembership'] = membership;
    next();
  };
}

export function requireOrganizationPermission(
  permissionService: IOrganizationPermissionService,
  permission: OrganizationPermissionCode,
): RequestHandler {
  return async (req, res, next) => {
    const userId = getAuthenticatedUserId(res);
    const organizationId = getOrganizationIdParam(req);
    const membership = await permissionService.requirePermission(
      userId,
      organizationId,
      permission,
    );
    res.locals['organizationMembership'] = membership;
    next();
  };
}

export function requireOrganizationOwner(
  permissionService: IOrganizationPermissionService,
): RequestHandler {
  return async (req, res, next) => {
    const userId = getAuthenticatedUserId(res);
    const organizationId = getOrganizationIdParam(req);
    const membership = await permissionService.requireOwner(userId, organizationId);
    res.locals['organizationMembership'] = membership;
    next();
  };
}
