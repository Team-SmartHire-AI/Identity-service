import type { Request, Response } from 'express';
import { z } from 'zod';
import type { GithubConfig } from '../config/env.ts';
import { logger } from '../config/logger.ts';
import { GITHUB_FLOW_MS } from '../services/github-auth.service.ts';
import type { IGithubAuthService } from '../services/interfaces/github-auth.interface.ts';
import { setRefreshTokenCookie } from '../utils/refresh-cookie.ts';
import { extractCookieValue } from '../utils/request.util.ts';

const callbackQuery = z.object({
  state: z.string().length(43),
  code: z.string().min(1).max(4096),
  error: z.never().optional(),
});

export class GithubAuthController {
  constructor(
    private readonly service: IGithubAuthService,
    private readonly config: GithubConfig,
  ) {}

  private flowCookie() {
    const secure = this.config.redirectUri.startsWith('https:');
    return {
      name: secure ? '__Host-smarthire_github' : 'smarthire_github',
      options: { secure, httpOnly: true, sameSite: 'lax' as const, path: '/' },
    };
  }

  public readonly start = async (_req: Request, res: Response): Promise<void> => {
    const { cookie, url } = await this.service.begin();
    const { name, options } = this.flowCookie();
    res.cookie(name, cookie, { ...options, maxAge: GITHUB_FLOW_MS });
    res.redirect(url);
  };

  public readonly callback = async (req: Request, res: Response): Promise<void> => {
    const { name, options } = this.flowCookie();
    const cookie = extractCookieValue(req.headers.cookie, name);
    const query = callbackQuery.safeParse(req.query);
    const failure = `${this.config.frontend}/login?error=github_failed`;
    res.clearCookie(name, options);

    if (!cookie || !query.success) {
      res.redirect(failure);
      return;
    }

    try {
      const result = await this.service.complete(cookie, query.data.state, query.data.code);
      setRefreshTokenCookie(res, result.refreshToken, result.refreshTokenMaxAgeMs);
      res.redirect(`${this.config.frontend}/`);
    } catch {
      // Provider and database exceptions may contain tokens or account details.
      logger.warn({ requestId: res.locals.requestId }, 'GitHub sign-in failed');
      res.redirect(failure);
    }
  };
}
