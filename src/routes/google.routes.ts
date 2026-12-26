import type { AppContainer } from '../container.js';
import { rateLimit } from 'express-rate-limit';
import { Router } from 'express';
import { API_ROUTES, HTTP_STATUS, RESPONSE_MESSAGES } from '../constants/index.js';

export function createGoogleRouter(google?: AppContainer['googleController']): Router {
  const router = Router();
  const start = API_ROUTES.AUTH_GOOGLE;
  const callback = API_ROUTES.AUTH_GOOGLE_CALLBACK;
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
      if (!google)
        return res
          .status(HTTP_STATUS.SERVICE_UNAVAILABLE)
          .json({ success: false, message: RESPONSE_MESSAGES.GOOGLE_AUTH_UNAVAILABLE });
      return next();
    },
    limit,
  );
  if (google) {
    router.get(start, google.start);
    router.get(callback, google.callback);
  }
  return router;
}
