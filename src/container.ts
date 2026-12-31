import { AdminLoginService, type IAdminLoginService } from './services/admin-login.service.ts';
import {
  AdminAuthorizationService,
  type IAdminAuthorizationService,
} from './services/admin-authorization.service.ts';
import { GoogleAuthController } from './controllers/google-auth.controller.ts';
import { GithubAuthController } from './controllers/github-auth.controller.ts';
import { AdminCompanyController } from './controllers/admin/admin-company.controller.ts';
import { AdminProfileController } from './controllers/admin/admin-profile.controller.ts';
import type { IAdminCompanyController } from './controllers/interfaces/admin/admin-company.controller.interface.ts';
import type { IAdminProfileController } from './controllers/interfaces/admin/admin-profile.controller.interface.ts';
import { DrizzleAdminCompanyRepository } from './repositories/implementations/admin/drizzle-admin-company.repository.ts';
import { OrganizationProfileController } from './controllers/organization/organization-profile.controller.ts';
import type { IOrganizationProfileController } from './controllers/interfaces/organization/organization-profile.controller.interface.ts';
import { DrizzleAdminProfileRepository } from './repositories/implementations/admin/drizzle-admin-profile.repository.ts';
import type { IAdminCompanyRepository } from './repositories/interfaces/admin/admin-company.repository.interface.ts';
import type { IAdminProfileRepository } from './repositories/interfaces/admin/admin-profile.repository.interface.ts';
import { AdminCompanyService } from './services/admin/admin-company.service.ts';
import { DrizzleOrganizationProfileRepository } from './repositories/implementations/organization/drizzle-organization-profile.repository.ts';
import type { IOrganizationProfileRepository } from './repositories/interfaces/organization/organization-profile.repository.interface.ts';
import { AdminProfileService } from './services/admin/admin-profile.service.ts';
import type { IAdminCompanyService } from './services/interfaces/admin/admin-company.service.interface.ts';
import type { IAdminProfileService } from './services/interfaces/admin/admin-profile.service.interface.ts';
import { OrganizationProfileService } from './services/organization/organization-profile.service.ts';
import type { IOrganizationProfileService } from './services/interfaces/organization/organization-profile.service.interface.ts';
import { RecruiterAuthorizationService } from './services/recruiter-authorization.service.ts';
import type { IRecruiterAuthorizationService } from './services/interfaces/recruiter-authorization.service.interface.ts';
import { requireRecruiter } from './middlewares/require-recruiter.middleware.ts';
import { DrizzleGithubUserRepository } from './repositories/implementations/drizzle-github-user.repository.ts';
import { DrizzleGoogleUserRepository } from './repositories/implementations/drizzle-google-user.repository.ts';
import { DrizzleOAuthStateRepository } from './repositories/implementations/drizzle-oauth-state.repository.ts';
import type { IGithubUserRepository } from './repositories/interfaces/github-user.repository.interface.ts';
import type { IGoogleUserRepository } from './repositories/interfaces/google-user.repository.interface.ts';
import type { IOAuthStateRepository } from './repositories/interfaces/oauth-state.repository.interface.ts';
import { GithubProvider } from './services/github.provider.ts';
import { GithubAuthService } from './services/github-auth.service.ts';
import { GoogleProvider } from './services/google.provider.ts';
import { GoogleAuthService } from './services/google-auth.service.ts';
import type {
  IGithubAuthService,
  IGithubProvider,
} from './services/interfaces/github-auth.interface.ts';
import type {
  IGoogleAuthService,
  IGoogleProvider,
} from './services/interfaces/google-auth.interface.ts';
import {
  LoginSessionService,
  type ILoginSessionService,
} from './services/login-session.service.ts';
import type { RequestHandler } from 'express';
import { requireAdmin } from './middlewares/require-admin.middleware.ts';
import { env } from './config/env.ts';
import { AuthController } from './controllers/auth.controller.ts';
import { HealthController } from './controllers/health.controller.ts';
import type { IAuthController } from './controllers/interfaces/auth.controller.interface.ts';
import type { IHealthController } from './controllers/interfaces/health.controller.interface.ts';
import { db } from './db/index.ts';
import { DrizzleOtpRepository } from './repositories/implementations/drizzle-otp.repository.ts';
import { DrizzlePasswordResetTokenRepository } from './repositories/implementations/drizzle-password-reset-token.repository.ts';
import { DrizzleRefreshTokenRepository } from './repositories/implementations/drizzle-refresh-token.repository.ts';

import type { IPasswordResetTokenRepository } from './repositories/interfaces/password-reset-token.repository.interface.ts';
import type { IRefreshTokenRepository } from './repositories/interfaces/refresh-token.repository.interface.ts';
import { DrizzleUserRepository } from './repositories/implementations/drizzle-user.repository.ts';
import type { IOtpRepository } from './repositories/interfaces/otp.repository.interface.ts';
import type { IUserRepository } from './repositories/interfaces/user.repository.interface.ts';
import { AuthService } from './services/auth.service.ts';
import { HealthService } from './services/health.service.ts';
import type { IAuthEventPublisher } from './services/interfaces/auth-event-publisher.interface.ts';
import type { IAuthService } from './services/interfaces/auth.service.interface.ts';
import type { IHealthService } from './services/interfaces/health.service.interface.ts';
import type { IPasswordHasher } from './services/interfaces/password-hasher.interface.ts';
import type { ITokenService } from './services/interfaces/token.service.interface.ts';
import { ScryptPasswordHasher } from './services/password-hasher.service.ts';
import { RabbitMqAuthEventPublisher } from './services/rabbitmq-auth-event.publisher.ts';
import { HmacTokenService } from './services/token.service.ts';

export interface AppContainer {
  sessions: ILoginSessionService;
  adminLogin: IAdminLoginService;
  adminAuthorization: IAdminAuthorizationService;
  adminGuard: RequestHandler;
  adminCompanyRepository: IAdminCompanyRepository;
  adminCompanyService: IAdminCompanyService;
  adminCompanyController: IAdminCompanyController;
  adminProfileRepository: IAdminProfileRepository;
  adminProfileService: IAdminProfileService;
  adminProfileController: IAdminProfileController;
  recruiterAuthorization: IRecruiterAuthorizationService;
  recruiterGuard: RequestHandler;
  organizationProfileRepository: IOrganizationProfileRepository;
  organizationProfileService: IOrganizationProfileService;
  organizationProfileController: IOrganizationProfileController;
  googleUserRepository: IGoogleUserRepository;
  googleProvider?: IGoogleProvider;
  googleAuthService?: IGoogleAuthService;
  googleController?: Pick<GoogleAuthController, 'start' | 'callback'>;
  githubUserRepository: IGithubUserRepository;
  oauthStateRepository: IOAuthStateRepository;
  githubProvider?: IGithubProvider;
  githubAuthService?: IGithubAuthService;
  githubController?: Pick<GithubAuthController, 'start' | 'callback'>;
  healthService: IHealthService;
  healthController: IHealthController;
  userRepository: IUserRepository;
  otpRepository: IOtpRepository;
  passwordResetTokenRepository: IPasswordResetTokenRepository;
  refreshTokenRepository: IRefreshTokenRepository;
  passwordHasher: IPasswordHasher;
  tokenService: ITokenService;
  authEventPublisher: IAuthEventPublisher;
  authService: IAuthService;
  authController: IAuthController;
}

export type ContainerOverrides = Partial<AppContainer>;

export function createContainer(
  overrides: ContainerOverrides = {},
  googleConfig = env.google,
  githubConfig: typeof env.github | null = env.github,
): AppContainer {
  const healthService = overrides.healthService ?? new HealthService(env.serviceName);
  const healthController = overrides.healthController ?? new HealthController(healthService);

  const userRepository = overrides.userRepository ?? new DrizzleUserRepository(db);
  const otpRepository = overrides.otpRepository ?? new DrizzleOtpRepository(db);
  const passwordResetTokenRepository =
    overrides.passwordResetTokenRepository ?? new DrizzlePasswordResetTokenRepository(db);
  const refreshTokenRepository =
    overrides.refreshTokenRepository ?? new DrizzleRefreshTokenRepository(db);
  const passwordHasher = overrides.passwordHasher ?? new ScryptPasswordHasher();
  const tokenService =
    overrides.tokenService ??
    new HmacTokenService({
      accessSecret: env.jwtAccessSecret,
      refreshSecret: env.jwtRefreshSecret,
      accessTtlSeconds: env.jwtAccessTtlSeconds,
      refreshTtlSeconds: env.jwtRefreshTtlSeconds,
    });
  const authEventPublisher = overrides.authEventPublisher ?? new RabbitMqAuthEventPublisher();
  const sessions =
    overrides.sessions ??
    new LoginSessionService(userRepository, refreshTokenRepository, tokenService);
  const adminLogin =
    overrides.adminLogin ?? new AdminLoginService(userRepository, passwordHasher, sessions);
  const adminAuthorization =
    overrides.adminAuthorization ??
    new AdminAuthorizationService(tokenService, userRepository, refreshTokenRepository);
  const googleUserRepository =
    overrides.googleUserRepository ?? new DrizzleGoogleUserRepository(db);
  const googleProvider =
    overrides.googleProvider ?? (googleConfig && new GoogleProvider(googleConfig));
  const googleAuthService =
    overrides.googleAuthService ??
    (googleProvider &&
      new GoogleAuthService(googleProvider, googleUserRepository, passwordHasher, sessions));
  const googleController =
    overrides.googleController ??
    (googleConfig &&
      googleAuthService &&
      new GoogleAuthController(googleAuthService, googleConfig));
  const githubUserRepository =
    overrides.githubUserRepository ?? new DrizzleGithubUserRepository(db);
  const oauthStateRepository =
    overrides.oauthStateRepository ?? new DrizzleOAuthStateRepository(db);
  const resolvedGithubConfig = githubConfig ?? undefined;
  const githubProvider =
    overrides.githubProvider ?? (resolvedGithubConfig && new GithubProvider(resolvedGithubConfig));
  const githubAuthService =
    overrides.githubAuthService ??
    (githubProvider &&
      new GithubAuthService(
        githubProvider,
        githubUserRepository,
        passwordHasher,
        sessions,
        oauthStateRepository,
      ));
  const githubController =
    overrides.githubController ??
    (resolvedGithubConfig &&
      githubAuthService &&
      new GithubAuthController(githubAuthService, resolvedGithubConfig));
  const authService =
    overrides.authService ??
    new AuthService(
      userRepository,
      otpRepository,
      passwordResetTokenRepository,
      sessions,
      passwordHasher,
      authEventPublisher,
    );
  const authController = overrides.authController ?? new AuthController(authService, adminLogin);
  const adminCompanyRepository =
    overrides.adminCompanyRepository ?? new DrizzleAdminCompanyRepository(db);
  const adminCompanyService =
    overrides.adminCompanyService ?? new AdminCompanyService(adminCompanyRepository);
  const adminCompanyController =
    overrides.adminCompanyController ?? new AdminCompanyController(adminCompanyService);
  const adminProfileRepository =
    overrides.adminProfileRepository ?? new DrizzleAdminProfileRepository(db);
  const adminProfileService =
    overrides.adminProfileService ?? new AdminProfileService(adminProfileRepository);
  const adminProfileController =
    overrides.adminProfileController ?? new AdminProfileController(adminProfileService);
  const recruiterAuthorization =
    overrides.recruiterAuthorization ??
    new RecruiterAuthorizationService(tokenService, userRepository, refreshTokenRepository);
  const organizationProfileRepository =
    overrides.organizationProfileRepository ?? new DrizzleOrganizationProfileRepository(db);
  const organizationProfileService =
    overrides.organizationProfileService ??
    new OrganizationProfileService(organizationProfileRepository);
  const organizationProfileController =
    overrides.organizationProfileController ??
    new OrganizationProfileController(organizationProfileService);

  return {
    sessions,
    adminLogin,
    adminAuthorization,
    adminGuard: overrides.adminGuard ?? requireAdmin(adminAuthorization),
    adminCompanyRepository,
    adminCompanyService,
    adminCompanyController,
    adminProfileRepository,
    adminProfileService,
    adminProfileController,
    recruiterAuthorization,
    recruiterGuard: overrides.recruiterGuard ?? requireRecruiter(recruiterAuthorization),
    organizationProfileRepository,
    organizationProfileService,
    organizationProfileController,
    googleUserRepository,
    googleProvider,
    googleAuthService,
    googleController,
    githubUserRepository,
    oauthStateRepository,
    githubProvider,
    githubAuthService,
    githubController,
    healthService,
    healthController,
    userRepository,
    otpRepository,
    passwordResetTokenRepository,
    refreshTokenRepository,
    passwordHasher,
    tokenService,
    authEventPublisher,
    authService,
    authController,
  };
}
