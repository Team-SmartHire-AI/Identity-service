import { CandidateAccountController } from './controllers/candidate/candidate-account.controller';
import { DrizzleCandidateAccountRepository } from './repositories/implementations/candidate/drizzle-candidate-account.repository';
import type { ICandidateAccountRepository } from './repositories/interfaces/candidate/candidate-account.repository.interface';
import { CandidateAccountService } from './services/candidate-account.service';
import type { ICandidateAccountService } from './services/interfaces/candidate/candidate-account.service.interface';
import { AdminLoginService, type IAdminLoginService } from './services/admin-login.service';
import {
  AdminAuthorizationService,
  type IAdminAuthorizationService,
} from './services/admin-authorization.service';
import { GoogleAuthController } from './controllers/google-auth.controller';
import { GithubAuthController } from './controllers/github-auth.controller';
import { AdminCompanyController } from './controllers/admin/admin-company.controller';
import { AdminProfileController } from './controllers/admin/admin-profile.controller';
import type { IAdminCompanyController } from './controllers/interfaces/admin/admin-company.controller.interface';
import type { IAdminProfileController } from './controllers/interfaces/admin/admin-profile.controller.interface';
import { CandidateProfileController } from './controllers/candidate/candidate-profile.controller';
import type { ICandidateProfileController } from './controllers/interfaces/candidate/candidate-profile.controller.interface';
import { DrizzleAdminCompanyRepository } from './repositories/implementations/admin/drizzle-admin-company.repository';
import { OrganizationProfileController } from './controllers/organization/organization-profile.controller';
import type { IOrganizationProfileController } from './controllers/interfaces/organization/organization-profile.controller.interface';
import { DrizzleAdminProfileRepository } from './repositories/implementations/admin/drizzle-admin-profile.repository';
import type { IAdminCompanyRepository } from './repositories/interfaces/admin/admin-company.repository.interface';
import type { IAdminProfileRepository } from './repositories/interfaces/admin/admin-profile.repository.interface';
import { DrizzleCandidateProfileRepository } from './repositories/implementations/candidate/drizzle-candidate-profile.repository';
import type { ICandidateProfileRepository } from './repositories/interfaces/candidate/candidate-profile.repository.interface';
import { AdminCompanyService } from './services/admin/admin-company.service';
import { DrizzleOrganizationProfileRepository } from './repositories/implementations/organization/drizzle-organization-profile.repository';
import type { IOrganizationProfileRepository } from './repositories/interfaces/organization/organization-profile.repository.interface';
import { AdminProfileService } from './services/admin/admin-profile.service';
import type { IAdminCompanyService } from './services/interfaces/admin/admin-company.service.interface';
import type { IAdminProfileService } from './services/interfaces/admin/admin-profile.service.interface';
import { CandidateProfileService } from './services/candidate/candidate-profile.service';
import type { ICandidateProfileService } from './services/interfaces/candidate/candidate-profile.service.interface';
import { OrganizationProfileService } from './services/organization/organization-profile.service';
import type { IOrganizationProfileService } from './services/interfaces/organization/organization-profile.service.interface';
import { CandidateAuthorizationService } from './services/candidate-authorization.service';
import type { ICandidateAuthorizationService } from './services/interfaces/candidate-authorization.service.interface';
import { RecruiterAuthorizationService } from './services/recruiter-authorization.service';
import type { IRecruiterAuthorizationService } from './services/interfaces/recruiter-authorization.service.interface';
import { requireCandidate } from './middlewares/require-candidate.middleware';
import { requireRecruiter } from './middlewares/require-recruiter.middleware';
import { DrizzleGithubUserRepository } from './repositories/implementations/drizzle-github-user.repository';
import { DrizzleGoogleUserRepository } from './repositories/implementations/drizzle-google-user.repository';
import { DrizzleOAuthStateRepository } from './repositories/implementations/drizzle-oauth-state.repository';
import type { IGithubUserRepository } from './repositories/interfaces/github-user.repository.interface';
import type { IGoogleUserRepository } from './repositories/interfaces/google-user.repository.interface';
import type { IOAuthStateRepository } from './repositories/interfaces/oauth-state.repository.interface';
import { GithubProvider } from './services/github.provider';
import { GithubAuthService } from './services/github-auth.service';
import { GoogleProvider } from './services/google.provider';
import { GoogleAuthService } from './services/google-auth.service';
import type {
  IGithubAuthService,
  IGithubProvider,
} from './services/interfaces/github-auth.interface';
import type {
  IGoogleAuthService,
  IGoogleProvider,
} from './services/interfaces/google-auth.interface';
import { LoginSessionService, type ILoginSessionService } from './services/login-session.service';
import type { RequestHandler } from 'express';
import { requireAdmin } from './middlewares/require-admin.middleware';
import { env } from './config/env';
import { AuthController } from './controllers/auth.controller';
import { HealthController } from './controllers/health.controller';
import type { IAuthController } from './controllers/interfaces/auth.controller.interface';
import type { IHealthController } from './controllers/interfaces/health.controller.interface';
import { db } from './db/index';
import { DrizzleOtpRepository } from './repositories/implementations/drizzle-otp.repository';
import { DrizzlePasswordResetTokenRepository } from './repositories/implementations/drizzle-password-reset-token.repository';
import { DrizzleRefreshTokenRepository } from './repositories/implementations/drizzle-refresh-token.repository';
import type { IPasswordResetTokenRepository } from './repositories/interfaces/password-reset-token.repository.interface';
import type { IRefreshTokenRepository } from './repositories/interfaces/refresh-token.repository.interface';
import { DrizzleUserRepository } from './repositories/implementations/drizzle-user.repository';
import type { IOtpRepository } from './repositories/interfaces/otp.repository.interface';
import type { IUserRepository } from './repositories/interfaces/user.repository.interface';
import { AuthService } from './services/auth.service';
import { HealthService } from './services/health.service';
import type { IAuthEventPublisher } from './services/interfaces/auth-event-publisher.interface';
import type { IAuthService } from './services/interfaces/auth.service.interface';
import type { IHealthService } from './services/interfaces/health.service.interface';
import type { IPasswordHasher } from './services/interfaces/password-hasher.interface';
import type { ITokenService } from './services/interfaces/token.service.interface';
import { ScryptPasswordHasher } from './services/password-hasher.service';
import { RabbitMqAuthEventPublisher } from './services/rabbitmq-auth-event.publisher';
import { HmacTokenService } from './services/token.service';
import { RESUME_CONFIG } from './constants/index';
import { ResumeController } from './controllers/resume.controller';
import type { IResumeController } from './controllers/interfaces/resume.controller.interface';
import { DrizzleResumeRepository } from './repositories/implementations/drizzle-resume.repository';
import type { IResumeRepository } from './repositories/interfaces/resume.repository.interface';
import type { IFileStorageService } from './services/interfaces/file-storage.interface';
import type { IResumeEventPublisher } from './services/interfaces/resume-event-publisher.interface';
import type { IResumeService } from './services/interfaces/resume.service.interface';
import { LocalFileStorageService } from './services/local-file-storage.service';
import { RabbitMqResumeEventPublisher } from './services/rabbitmq-resume-event.publisher';
import { ResumeService } from './services/resume.service';

export interface AppContainer {
  candidateAccountRepository: ICandidateAccountRepository;
  candidateAccountService: ICandidateAccountService;
  candidateAccountController: Pick<CandidateAccountController, 'me'>;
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
  resumeRepository: IResumeRepository;
  fileStorageService: IFileStorageService;
  resumeEventPublisher: IResumeEventPublisher;
  resumeService: IResumeService;
  resumeController: IResumeController;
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
  const candidateAuthorization =
    overrides.candidateAuthorization ??
    new CandidateAuthorizationService(tokenService, userRepository, refreshTokenRepository);
  const candidateProfileRepository =
    overrides.candidateProfileRepository ?? new DrizzleCandidateProfileRepository(db);
  const candidateProfileService =
    overrides.candidateProfileService ?? new CandidateProfileService(candidateProfileRepository);
  const candidateProfileController =
    overrides.candidateProfileController ?? new CandidateProfileController(candidateProfileService);

  const candidateAccountRepository =
    overrides.candidateAccountRepository ?? new DrizzleCandidateAccountRepository(db);
  const candidateAccountService =
    overrides.candidateAccountService ??
    new CandidateAccountService(tokenService, candidateAccountRepository);
  const candidateAccountController =
    overrides.candidateAccountController ?? new CandidateAccountController();

  const resumeRepository = overrides.resumeRepository ?? new DrizzleResumeRepository(db);
  const fileStorageService =
    overrides.fileStorageService ?? new LocalFileStorageService(RESUME_CONFIG.STORAGE_DIR);
  const resumeEventPublisher = overrides.resumeEventPublisher ?? new RabbitMqResumeEventPublisher();
  const resumeService =
    overrides.resumeService ??
    new ResumeService(resumeRepository, fileStorageService, resumeEventPublisher);
  const resumeController = overrides.resumeController ?? new ResumeController(resumeService);
  return {
    candidateAccountRepository,
    candidateAccountService,
    candidateAccountController,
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
    candidateAuthorization,
    candidateGuard: overrides.candidateGuard ?? requireCandidate(candidateAuthorization),
    candidateProfileRepository,
    candidateProfileService,
    candidateProfileController,
    resumeRepository,
    fileStorageService,
    resumeEventPublisher,
    resumeService,
    resumeController,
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
