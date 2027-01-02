import { checkAuthOrigin } from './middlewares/auth-origin.middleware';
import cors from 'cors';
import express, { type Express } from 'express';
import helmet from 'helmet';
import { env } from './config/env';
import { API_ROUTES, APP_LIMITS, HTTP_STATUS } from './constants/index';
import { createContainer, type AppContainer } from './container';
import { errorMiddleware } from './middlewares/error.middleware';
import { notFoundMiddleware } from './middlewares/not-found.middleware';
import { requestLoggerMiddleware } from './middlewares/request-logger.middleware';
import { createHealthRouter } from './routes/health.routes';
import { createApiRouter } from './routes/index';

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
      API_ROUTES.ORGANIZATIONS_PREFIX,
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
      container.adminCompanyController,
      container.organizationProfileController,
      container.recruiterGuard,
      {
        authGuard: container.organizationAuthGuard,
        permissionService: container.organizationPermissionService,
        permissionController: container.organizationPermissionController,
        roleController: container.organizationRoleController,
        membershipController: container.organizationMembershipController,
      },
    ),
  );

  app.use(notFoundMiddleware);
  app.use(errorMiddleware);

  return app;
}
