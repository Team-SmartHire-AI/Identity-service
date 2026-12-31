import type { Request, Response } from 'express';
import { z } from 'zod';
import type { GoogleConfig } from '../config/env.js';
import { logger } from '../config/logger.js';
import { GOOGLE_FLOW_MS } from '../services/google-auth.service.js';
import type { IGoogleAuthService } from '../services/interfaces/google-auth.interface.js';
import { extractCookieValue } from '../utils/request.util.js';
import { setRefreshTokenCookie } from '../utils/refresh-cookie.js';

const callbackQuery = z.object({
  state: z.string().length(43),
  code: z.string().min(1).max(4096),
  error: z.never().optional(),
});

export class GoogleAuthController {
  constructor(
    private readonly service: IGoogleAuthService,
    private readonly config: GoogleConfig,
  ) {}

  private flowCookie() {
    const secure = this.config.redirectUri.startsWith('https:');
    return {
      name: secure ? '__Host-smarthire_google' : 'smarthire_google',
      options: { secure, httpOnly: true, sameSite: 'lax' as const, path: '/' },
    };
  }

  readonly start = (_req: Request, res: Response) => {
    const { cookie, url } = this.service.begin();
    const { name, options } = this.flowCookie();
    res.cookie(name, cookie, { ...options, maxAge: GOOGLE_FLOW_MS });
    res.redirect(url);
  };

  readonly callback = async (req: Request, res: Response) => {
    const { name, options } = this.flowCookie();
    const cookie = extractCookieValue(req.headers.cookie, name);
    const query = callbackQuery.safeParse(req.query);
    const failure = this.config.frontend + '/login?error=google_failed';
    res.clearCookie(name, options);
    if (!cookie || !query.success) return res.redirect(failure);
    try {
      const result = await this.service.complete(cookie, query.data.state, query.data.code);
      setRefreshTokenCookie(res, result.refreshToken, result.refreshTokenMaxAgeMs);
      return res.redirect(this.config.frontend + '/');
    } catch {
      // Provider and database exceptions may contain tokens or account details.
      logger.warn({ requestId: res.locals.requestId }, 'Google sign-in failed');
      return res.redirect(failure);
    }
  };
}
