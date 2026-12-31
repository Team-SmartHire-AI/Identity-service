import type { Request } from 'express';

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
