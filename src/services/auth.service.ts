import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { APP_LIMITS, LOG_MESSAGES, RESPONSE_MESSAGES } from '../constants/index.js';
import type {
  AuthLoginResult,
  ForgotPasswordRequestDto,
  LoginRequestDto,
  RecruiterRegisterRequestDto,
  RegisterRequestDto,
  RegisterResponseDto,
  ResendOtpRequestDto,
  ResetPasswordRequestDto,
  VerifyOtpRequestDto,
  VerifyOtpResponseDto,
} from '../dtos/auth.dto.js';
import { AppError } from '../errors/app.error.js';
import { AuthMapper } from '../mappers/auth.mapper.js';
import type { OtpPurpose } from '../models/otp.model.js';
import type { User, UserRole } from '../models/user.model.js';
import type { IOtpRepository } from '../repositories/interfaces/otp.repository.interface.js';
import type { IPasswordResetTokenRepository } from '../repositories/interfaces/password-reset-token.repository.interface.js';
import type { ILoginSessionService } from './login-session.service.js';
import type { IUserRepository } from '../repositories/interfaces/user.repository.interface.js';
import {
  generateNumericOtp,
  generateResetToken,
  hashHmacSha256,
  hashOtp,
  verifyOtpHmac,
} from '../utils/otp.util.js';
import type { IAuthEventPublisher } from './interfaces/auth-event-publisher.interface.js';
import type { IAuthService, LogoutParams } from './interfaces/auth.service.interface.js';
import type { IPasswordHasher } from './interfaces/password-hasher.interface.js';

const TEST_MIN_RECOVERY_RESPONSE_MS = 20;

async function withMinimumResponseDuration<T>(operation: () => Promise<T>): Promise<T> {
  const startedAtNs = process.hrtime.bigint();
  const minimumDurationMs = env.isTest
    ? TEST_MIN_RECOVERY_RESPONSE_MS
    : APP_LIMITS.FORGOT_PASSWORD_MIN_RESPONSE_MS;

  try {
    return await operation();
  } finally {
    const elapsedMs = Number(process.hrtime.bigint() - startedAtNs) / 1_000_000;
    const remainingMs = minimumDurationMs - elapsedMs;
    if (remainingMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, Math.ceil(remainingMs)));
    }
  }
}

export class AuthService implements IAuthService {
  constructor(
    private readonly userRepository: IUserRepository,
    private readonly otpRepository: IOtpRepository,
    private readonly passwordResetTokenRepository: IPasswordResetTokenRepository,
    private readonly sessions: ILoginSessionService,
    private readonly passwordHasher: IPasswordHasher,
    private readonly authEventPublisher?: IAuthEventPublisher,
  ) {}

  public async register(input: RegisterRequestDto): Promise<RegisterResponseDto> {
    return this.createAccount({
      name: input.fullName.trim(),
      email: input.email,
      password: input.password,
      role: 'CANDIDATE',
    });
  }

  public async registerRecruiter(input: RecruiterRegisterRequestDto): Promise<RegisterResponseDto> {
    return this.createAccount({
      name: input.companyName.trim(),
      email: input.email,
      password: input.password,
      role: 'RECRUITER',
    });
  }

  public async login(input: LoginRequestDto): Promise<AuthLoginResult> {
    const normalizedEmail = input.email.trim().toLowerCase();
    const user = await this.userRepository.findByEmail(normalizedEmail);

    if (!user || user.role === 'ADMIN') {
      await this.passwordHasher.hash(input.password);
      throw AppError.unauthorized(RESPONSE_MESSAGES.INVALID_CREDENTIALS);
    }
    if (!(await this.passwordHasher.verify(input.password, user.password))) {
      throw AppError.unauthorized(RESPONSE_MESSAGES.INVALID_CREDENTIALS);
    }

    if (user.status === 'UNVERIFIED') {
      throw AppError.forbidden(RESPONSE_MESSAGES.ACCOUNT_UNVERIFIED);
    }

    if (user.status === 'SUSPENDED') {
      throw AppError.forbidden(RESPONSE_MESSAGES.ACCOUNT_SUSPENDED);
    }

    return this.sessions.create(user);
  }

  public refreshToken(token: string | null) {
    return this.sessions.refreshToken(token);
  }

  public logout(params: LogoutParams) {
    return this.sessions.logout(params);
  }

  public async verifyOtp(input: VerifyOtpRequestDto): Promise<VerifyOtpResponseDto> {
    const purpose: OtpPurpose = input.purpose ?? 'EMAIL_VERIFICATION';
    const normalizedEmail = input.email.trim().toLowerCase();
    const user = await this.userRepository.findByEmail(normalizedEmail);

    if (!user || (purpose === 'EMAIL_VERIFICATION' && user.role === 'ADMIN')) {
      throw AppError.badRequest(RESPONSE_MESSAGES.OTP_INVALID_OR_EXPIRED);
    }

    if (user.status === 'SUSPENDED') {
      throw AppError.forbidden(RESPONSE_MESSAGES.ACCOUNT_SUSPENDED);
    }

    if (purpose === 'EMAIL_VERIFICATION' && user.status !== 'UNVERIFIED') {
      throw AppError.badRequest(RESPONSE_MESSAGES.ACCOUNT_NOT_PENDING_VERIFICATION);
    }

    const otpRecord = await this.otpRepository.findLatestByUserId(user.id, purpose);
    const now = new Date();

    if (
      !otpRecord ||
      otpRecord.consumedAt !== null ||
      otpRecord.expiresAt.getTime() <= now.getTime()
    ) {
      throw AppError.badRequest(RESPONSE_MESSAGES.OTP_INVALID_OR_EXPIRED);
    }

    if (otpRecord.attempts >= env.otpMaxAttempts) {
      throw AppError.tooManyRequests(RESPONSE_MESSAGES.OTP_MAX_ATTEMPTS_EXCEEDED);
    }

    const isOtpValid = verifyOtpHmac(input.otp, otpRecord.otpHash, env.otpHmacSecret);
    if (!isOtpValid) {
      await this.otpRepository.incrementAttempts(otpRecord.id);
      throw AppError.badRequest(RESPONSE_MESSAGES.OTP_INVALID_OR_EXPIRED);
    }

    if (purpose === 'PASSWORD_RESET') {
      const consumed = await this.otpRepository.consumeOtpIfValid(
        otpRecord.id,
        now,
        env.otpMaxAttempts,
      );
      if (!consumed) {
        throw AppError.badRequest(RESPONSE_MESSAGES.OTP_INVALID_OR_EXPIRED);
      }

      const resetToken = generateResetToken();
      const tokenHash = hashHmacSha256(resetToken, env.passwordResetHmacSecret);
      const expiresAt = new Date(Date.now() + env.passwordResetTtlSeconds * 1000);

      await this.passwordResetTokenRepository.replaceUserToken({
        userId: user.id,
        tokenHash,
        expiresAt,
      });

      return {
        user: AuthMapper.toUserDto(user),
        resetToken,
      };
    }

    const verifiedUser = await this.otpRepository.consumeAndVerifyUser(
      otpRecord.id,
      user.id,
      now,
      env.otpMaxAttempts,
    );
    if (!verifiedUser) {
      throw AppError.badRequest(RESPONSE_MESSAGES.OTP_INVALID_OR_EXPIRED);
    }

    return {
      user: AuthMapper.toUserDto(verifiedUser),
    };
  }

  public async resendOtp(input: ResendOtpRequestDto): Promise<void> {
    await withMinimumResponseDuration(async () => {
      const purpose: OtpPurpose = input.purpose ?? 'EMAIL_VERIFICATION';
      const normalizedEmail = input.email.trim().toLowerCase();
      const user = await this.userRepository.findByEmail(normalizedEmail);

      if (
        !user ||
        user.status === 'SUSPENDED' ||
        (purpose === 'EMAIL_VERIFICATION' &&
          (user.role === 'ADMIN' || user.status !== 'UNVERIFIED'))
      ) {
        // Match OTP hashing work and return identically to prevent account enumeration
        hashOtp('000000', env.otpHmacSecret);
        return;
      }

      await this.issueAndStoreOtp(user, purpose, env.otpResendCooldownSeconds, {
        suppressCooldownError: true,
      });
    });
  }

  public async forgotPassword(input: ForgotPasswordRequestDto): Promise<void> {
    await withMinimumResponseDuration(async () => {
      const normalizedEmail = input.email.trim().toLowerCase();
      const user = await this.userRepository.findByEmail(normalizedEmail);

      if (!user || user.status === 'SUSPENDED') {
        // Match OTP hashing work and return identically to prevent account enumeration
        hashOtp('000000', env.otpHmacSecret);
        return;
      }

      await this.issueAndStoreOtp(user, 'PASSWORD_RESET', env.otpResendCooldownSeconds, {
        suppressCooldownError: true,
      });
    });
  }

  public async resetPassword(input: ResetPasswordRequestDto): Promise<void> {
    const tokenHash = hashHmacSha256(input.token.trim(), env.passwordResetHmacSecret);
    const now = new Date();
    const tokenRecord = await this.passwordResetTokenRepository.findActiveByTokenHash(
      tokenHash,
      now,
    );

    if (!tokenRecord) {
      throw AppError.badRequest(RESPONSE_MESSAGES.PASSWORD_RESET_TOKEN_INVALID);
    }

    const user = await this.userRepository.findById(tokenRecord.userId);
    if (!user || user.status === 'SUSPENDED') {
      throw AppError.badRequest(RESPONSE_MESSAGES.PASSWORD_RESET_TOKEN_INVALID);
    }

    const hashedPassword = await this.passwordHasher.hash(input.newPassword);
    const resetApplied = await this.passwordResetTokenRepository.consumeAndResetPassword({
      tokenId: tokenRecord.id,
      userId: user.id,
      hashedPassword,
      now,
    });

    if (!resetApplied) {
      throw AppError.badRequest(RESPONSE_MESSAGES.PASSWORD_RESET_TOKEN_INVALID);
    }
  }

  private async createAccount(input: {
    name: string;
    email: string;
    password: string;
    role: UserRole;
  }): Promise<RegisterResponseDto> {
    const normalizedEmail = input.email.trim().toLowerCase();
    const existingUser = await this.userRepository.findByEmail(normalizedEmail);

    if (existingUser && existingUser.status !== 'UNVERIFIED') {
      throw AppError.conflict(RESPONSE_MESSAGES.EMAIL_ALREADY_EXISTS);
    }

    const hashedPassword = await this.passwordHasher.hash(input.password);

    if (existingUser) {
      const updatedUser = await this.userRepository.updateUnverifiedRegistration(existingUser.id, {
        name: input.name,
        password: hashedPassword,
        role: input.role,
      });
      if (!updatedUser) {
        throw AppError.conflict(RESPONSE_MESSAGES.EMAIL_ALREADY_EXISTS);
      }

      await this.issueAndStoreOtp(updatedUser, 'EMAIL_VERIFICATION', 0);
      return { user: AuthMapper.toUserDto(updatedUser) };
    }

    const createdUser = await this.userRepository.createUser({
      name: input.name,
      email: normalizedEmail,
      password: hashedPassword,
      role: input.role,
    });

    const userDto = AuthMapper.toUserDto(createdUser);

    await this.issueAndStoreOtp(createdUser, 'EMAIL_VERIFICATION', 0);

    return { user: userDto };
  }

  private async issueAndStoreOtp(
    user: User,
    purpose: OtpPurpose,
    cooldownSeconds: number,
    options: { suppressCooldownError?: boolean } = {},
  ): Promise<void> {
    const otp = generateNumericOtp();
    const otpHash = hashOtp(otp, env.otpHmacSecret);
    const expiresAt = new Date(Date.now() + env.otpTtlSeconds * 1000);

    const replaced = await this.otpRepository.replaceUserOtpWithCooldown(
      {
        userId: user.id,
        purpose,
        otpHash,
        expiresAt,
      },
      cooldownSeconds,
    );

    if (!replaced) {
      if (options.suppressCooldownError) {
        return;
      }
      throw AppError.tooManyRequests(RESPONSE_MESSAGES.OTP_RESEND_COOLDOWN);
    }

    try {
      await this.otpRepository.deleteExpired(new Date());
    } catch (err) {
      logger.warn({ err }, 'Failed to clean up expired OTP records');
    }

    if (this.authEventPublisher) {
      try {
        await this.authEventPublisher.publishOtpEmailRequested({
          userId: user.id,
          email: user.email,
          name: user.name,
          otp,
          expiresAt: expiresAt.toISOString(),
          purpose,
        });
      } catch (err) {
        logger.warn({ err, userId: user.id }, LOG_MESSAGES.OTP_EVENT_PUBLISH_FAILED);
      }
    }
  }
}
