import type { Request, Response } from 'express';
import { RESPONSE_MESSAGES } from '../constants/index.js';
import type { AuthUserDto } from '../dtos/auth.dto.js';
import { AppError } from '../errors/app.error.js';

export function getAuthenticatedUserId(
  res: Response,
  localsKey: 'admin' | 'recruiter' | 'candidate',
): string {
  const actor = res.locals[localsKey] as AuthUserDto | undefined;
  if (!actor?.id) {
    throw AppError.unauthorized(RESPONSE_MESSAGES.AUTHENTICATION_REQUIRED);
  }
  return actor.id;
}

export function getSanitizedRequestPath(
  req: Pick<Request, 'originalUrl' | 'baseUrl' | 'path'>,
): string {
  const rawUrl = req.originalUrl || `${req.baseUrl ?? ''}${req.path ?? ''}`;
  const [sanitizedPath] = rawUrl.split(/[?#]/, 1);
  return sanitizedPath && sanitizedPath.length > 0 ? sanitizedPath : '/';
}

export function extractCookieValue(
  cookieHeader: string | undefined,
  cookieName: string,
): string | null {
  if (!cookieHeader) {
    return null;
  }

  const pairs = cookieHeader.split(';');
  for (const pair of pairs) {
    const separatorIndex = pair.indexOf('=');
    if (separatorIndex === -1) {
      continue;
    }

    const name = pair.slice(0, separatorIndex).trim();
    if (name !== cookieName) {
      continue;
    }

    const rawValue = pair.slice(separatorIndex + 1).trim();
    if (!rawValue) {
      return null;
    }

    try {
      return decodeURIComponent(rawValue);
    } catch {
      return rawValue;
    }
  }

  return null;
}
