import { AdminLoginService, type IAdminLoginService } from './services/admin-login.service.js';
import {
  AdminAuthorizationService,
  type IAdminAuthorizationService,
} from './services/admin-authorization.service.js';
import { GoogleAuthController } from './controllers/google-auth.controller.js';
import { GithubAuthController } from './controllers/github-auth.controller.js';
import { AdminProfileController } from './controllers/admin/admin-profile.controller.js';
import type { IAdminProfileController } from './controllers/interfaces/admin/admin-profile.controller.interface.js';
import { CandidateProfileController } from './controllers/candidate/candidate-profile.controller.js';
import type { ICandidateProfileController } from './controllers/interfaces/candidate/candidate-profile.controller.interface.js';
import { OrganizationProfileController } from './controllers/organization/organization-profile.controller.js';
import type { IOrganizationProfileController } from './controllers/interfaces/organization/organization-profile.controller.interface.js';
import { DrizzleAdminProfileRepository } from './repositories/implementations/admin/drizzle-admin-profile.repository.js';
import type { IAdminProfileRepository } from './repositories/interfaces/admin/admin-profile.repository.interface.js';
import { DrizzleCandidateProfileRepository } from './repositories/implementations/candidate/drizzle-candidate-profile.repository.js';
import type { ICandidateProfileRepository } from './repositories/interfaces/candidate/candidate-profile.repository.interface.js';
import { DrizzleOrganizationProfileRepository } from './repositories/implementations/organization/drizzle-organization-profile.repository.js';
import type { IOrganizationProfileRepository } from './repositories/interfaces/organization/organization-profile.repository.interface.js';
import { AdminProfileService } from './services/admin/admin-profile.service.js';
import type { IAdminProfileService } from './services/interfaces/admin/admin-profile.service.interface.js';
import { CandidateProfileService } from './services/candidate/candidate-profile.service.js';
import type { ICandidateProfileService } from './services/interfaces/candidate/candidate-profile.service.interface.js';
import { OrganizationProfileService } from './services/organization/organization-profile.service.js';
import type { IOrganizationProfileService } from './services/interfaces/organization/organization-profile.service.interface.js';
import { CandidateAuthorizationService } from './services/candidate-authorization.service.js';
import type { ICandidateAuthorizationService } from './services/interfaces/candidate-authorization.service.interface.js';
import { RecruiterAuthorizationService } from './services/recruiter-authorization.service.js';
import type { IRecruiterAuthorizationService } from './services/interfaces/recruiter-authorization.service.interface.js';
import { requireCandidate } from './middlewares/require-candidate.middleware.js';
import { requireRecruiter } from './middlewares/require-recruiter.middleware.js';
import { DrizzleGithubUserRepository } from './repositories/implementations/drizzle-github-user.repository.js';
import { DrizzleGoogleUserRepository } from './repositories/implementations/drizzle-google-user.repository.js';
import { DrizzleOAuthStateRepository } from './repositories/implementations/drizzle-oauth-state.repository.js';
import type { IGithubUserRepository } from './repositories/interfaces/github-user.repository.interface.js';
import type { IGoogleUserRepository } from './repositories/interfaces/google-user.repository.interface.js';
import type { IOAuthStateRepository } from './repositories/interfaces/oauth-state.repository.interface.js';
import { GithubProvider } from './services/github.provider.js';
import { GithubAuthService } from './services/github-auth.service.js';
import { GoogleProvider } from './services/google.provider.js';
import { GoogleAuthService } from './services/google-auth.service.js';
import type {
  IGithubAuthService,
  IGithubProvider,
} from './services/interfaces/github-auth.interface.js';
import type {
  IGoogleAuthService,
  IGoogleProvider,
} from './services/interfaces/google-auth.interface.js';
import {
  LoginSessionService,
  type ILoginSessionService,
} from './services/login-session.service.js';
import type { RequestHandler } from 'express';
import { requireAdmin } from './middlewares/require-admin.middleware.js';
import { env } from './config/env.js';
import { AuthController } from './controllers/auth.controller.js';
import { HealthController } from './controllers/health.controller.js';
import type { IAuthController } from './controllers/interfaces/auth.controller.interface.js';
import type { IHealthController } from './controllers/interfaces/health.controller.interface.js';
import { db } from './db/index.js';
import { DrizzleOtpRepository } from './repositories/implementations/drizzle-otp.repository.js';
import { DrizzlePasswordResetTokenRepository } from './repositories/implementations/drizzle-password-reset-token.repository.js';
import { DrizzleRefreshTokenRepository } from './repositories/implementations/drizzle-refresh-token.repository.js';

import type { IPasswordResetTokenRepository } from './repositories/interfaces/password-reset-token.repository.interface.js';
import type { IRefreshTokenRepository } from './repositories/interfaces/refresh-token.repository.interface.js';
import { DrizzleUserRepository } from './repositories/implementations/drizzle-user.repository.js';
import type { IOtpRepository } from './repositories/interfaces/otp.repository.interface.js';
import type { IUserRepository } from './repositories/interfaces/user.repository.interface.js';
import { AuthService } from './services/auth.service.js';
import { HealthService } from './services/health.service.js';
import type { IAuthEventPublisher } from './services/interfaces/auth-event-publisher.interface.js';
import type { IAuthService } from './services/interfaces/auth.service.interface.js';
import type { IHealthService } from './services/interfaces/health.service.interface.js';
import type { IPasswordHasher } from './services/interfaces/password-hasher.interface.js';
import type { ITokenService } from './services/interfaces/token.service.interface.js';
import { ScryptPasswordHasher } from './services/password-hasher.service.js';
import { RabbitMqAuthEventPublisher } from './services/rabbitmq-auth-event.publisher.js';
import { HmacTokenService } from './services/token.service.js';

export interface AppContainer {
  sessions: ILoginSessionService;
  adminLogin: IAdminLoginService;
  adminAuthorization: IAdminAuthorizationService;
  adminGuard: RequestHandler;
  adminProfileRepository: IAdminProfileRepository;
  adminProfileService: IAdminProfileService;
  adminProfileController: IAdminProfileController;
  recruiterAuthorization: IRecruiterAuthorizationService;
  recruiterGuard: RequestHandler;
  organizationProfileRepository: IOrganizationProfileRepository;
  organizationProfileService: IOrganizationProfileService;
  organizationProfileController: IOrganizationProfileController;
  candidateAuthorization: ICandidateAuthorizationService;
  candidateGuard: RequestHandler;
  candidateProfileRepository: ICandidateProfileRepository;
  candidateProfileService: ICandidateProfileService;
  candidateProfileController: ICandidateProfileController;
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
  const candidateAuthorization =
    overrides.candidateAuthorization ??
    new CandidateAuthorizationService(tokenService, userRepository, refreshTokenRepository);
  const candidateProfileRepository =
    overrides.candidateProfileRepository ?? new DrizzleCandidateProfileRepository(db);
  const candidateProfileService =
    overrides.candidateProfileService ?? new CandidateProfileService(candidateProfileRepository);
  const candidateProfileController =
    overrides.candidateProfileController ?? new CandidateProfileController(candidateProfileService);

  return {
    sessions,
    adminLogin,
    adminAuthorization,
    adminGuard: overrides.adminGuard ?? requireAdmin(adminAuthorization),
    adminProfileRepository,
    adminProfileService,
    adminProfileController,
    recruiterAuthorization,
    recruiterGuard: overrides.recruiterGuard ?? requireRecruiter(recruiterAuthorization),
    organizationProfileRepository,
    organizationProfileService,
    organizationProfileController,
    candidateAuthorization,
    candidateGuard: overrides.candidateGuard ?? requireCandidate(candidateAuthorization),
    candidateProfileRepository,
    candidateProfileService,
    candidateProfileController,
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
