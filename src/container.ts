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

export function createContainer(overrides: ContainerOverrides = {}): AppContainer {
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
  const authService =
    overrides.authService ??
    new AuthService(
      userRepository,
      otpRepository,
      passwordResetTokenRepository,
      refreshTokenRepository,
      passwordHasher,
      tokenService,
      authEventPublisher,
    );
  const authController = overrides.authController ?? new AuthController(authService);

  return {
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
