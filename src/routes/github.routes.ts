import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { API_ROUTES, HTTP_STATUS, RESPONSE_MESSAGES } from '../constants/index.ts';
import type { AppContainer } from '../container.ts';

export function createGithubRouter(github?: AppContainer['githubController']): Router {
  const router = Router();
  const start = API_ROUTES.AUTH_GITHUB;
  const callback = API_ROUTES.AUTH_GITHUB_CALLBACK;
  const limit = rateLimit({
    windowMs: 60000,
    limit: 30,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
  });

  router.get(
    [start, callback],
    (_req, res, next) => {
      res.set({ 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' });
      if (!github) {
        return res
          .status(HTTP_STATUS.SERVICE_UNAVAILABLE)
          .json({ success: false, message: RESPONSE_MESSAGES.GITHUB_AUTH_UNAVAILABLE });
      }
      return next();
    },
    limit,
  );

  if (github) {
    router.get(start, github.start);
    router.get(callback, github.callback);
  }

  return router;
}
