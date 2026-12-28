import type { RequestHandler } from 'express';
import { API_ROUTES } from '../constants/routes.constants.js';
import { AppError } from '../errors/app.error.js';

export function checkAuthOrigin(allowedOrigins: readonly string[]): RequestHandler {
  return (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    // OAuth providers return via cross-site navigation. OAuth state and PKCE protect these callbacks.
    if (
      req.method === 'GET' &&
      (req.path === API_ROUTES.AUTH_GOOGLE_CALLBACK || req.path === API_ROUTES.AUTH_GITHUB_CALLBACK)
    ) {
      return next();
    }
    const origin = req.get('origin');
    // Reject browser form posts from untrusted origins even when CORS blocks reading the response.
    if (
      origin !== undefined
        ? !allowedOrigins.includes(origin)
        : req.get('sec-fetch-site') === 'cross-site'
    ) {
      throw AppError.forbidden('Untrusted request origin');
    }
    next();
  };
}
