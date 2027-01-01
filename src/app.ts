import { checkAuthOrigin } from './middlewares/auth-origin.middleware.js';
import cors from 'cors';
import express, { type Express } from 'express';
import helmet from 'helmet';
import { env } from './config/env.js';
import { API_ROUTES, APP_LIMITS, HTTP_STATUS } from './constants/index.js';
import { createContainer, type AppContainer } from './container.js';
import { errorMiddleware } from './middlewares/error.middleware.js';
import { notFoundMiddleware } from './middlewares/not-found.middleware.js';
import { requestLoggerMiddleware } from './middlewares/request-logger.middleware.js';
import { createHealthRouter } from './routes/health.routes.js';
import { createApiRouter } from './routes/index.js';

export function createApp(container: AppContainer = createContainer()): Express {
  const app = express();

  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(helmet());
  app.use(
    cors({
      origin: env.corsOrigins.includes('*') ? '*' : env.corsOrigins,
      credentials: !env.corsOrigins.includes('*'),
    }),
  );

  app.use(requestLoggerMiddleware);
  app.use(
    [
      API_ROUTES.AUTH_PREFIX,
      API_ROUTES.ADMIN_PREFIX,
      API_ROUTES.ORGANIZATION_PREFIX,
      API_ROUTES.CANDIDATE_PREFIX,
    ].map((prefix) => API_ROUTES.API_V1_PREFIX + prefix),
    checkAuthOrigin(env.corsOrigins),
  );
  app.use(express.json({ limit: APP_LIMITS.JSON_BODY_LIMIT }));
  app.use(express.urlencoded({ extended: true, limit: APP_LIMITS.URLENCODED_BODY_LIMIT }));
  app.get(API_ROUTES.FAVICON, (_req, res) => {
    res.status(HTTP_STATUS.NO_CONTENT).end();
  });

  app.use(API_ROUTES.HEALTH, createHealthRouter(container.healthController));
  app.use(
    API_ROUTES.API_V1_PREFIX,
    createApiRouter(
      container.authController,
      container.adminGuard,
      container.googleController,
      container.githubController,
      container.adminProfileController,
      container.organizationProfileController,
      container.recruiterGuard,
      container.candidateProfileController,
      container.candidateGuard,
    ),
  );

  app.use(notFoundMiddleware);
  app.use(errorMiddleware);

  return app;
}
