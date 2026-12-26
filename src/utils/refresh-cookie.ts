import type { Response } from 'express';
import { env } from '../config/env.js';
import { AUTH_COOKIE_CONFIG } from '../constants/index.js';

export function setRefreshTokenCookie(res: Response, refreshToken: string, maxAge: number): void {
  res.cookie(AUTH_COOKIE_CONFIG.REFRESH_TOKEN_NAME, refreshToken, {
    httpOnly: true,
    secure: env.isProduction,
    sameSite: AUTH_COOKIE_CONFIG.SAME_SITE,
    path: AUTH_COOKIE_CONFIG.PATH,
    maxAge,
  });
}
