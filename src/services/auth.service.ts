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
import type { IRefreshTokenRepository } from '../repositories/interfaces/refresh-token.repository.interface.js';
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
import type { ITokenService } from './interfaces/token.service.interface.js';

const TEST_MIN_FORGOT_PASSWORD_MS = 20;

async function ensureMinimumResponseDuration(
  startedAtNs: bigint,
  minimumDurationMs: number,
): Promise<void> {
  const elapsedMs = Number(process.hrtime.bigint() - startedAtNs) / 1_000_000;
  const remainingMs = minimumDurationMs - elapsedMs;
  if (remainingMs > 0) {
    await new Promise((resolve) => setTimeout(resolve, Math.ceil(remainingMs)));
  }
}

export class AuthService implements IAuthService {
  constructor(
    private readonly userRepository: IUserRepository,
    private readonly otpRepository: IOtpRepository,
    private readonly passwordResetTokenRepository: IPasswordResetTokenRepository,
    private readonly refreshTokenRepository: IRefreshTokenRepository,
    private readonly passwordHasher: IPasswordHasher,
    private readonly tokenService: ITokenService,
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

    if (!user) {
      throw AppError.unauthorized(RESPONSE_MESSAGES.INVALID_CREDENTIALS);
    }

    const passwordMatches = await this.passwordHasher.verify(input.password, user.password);
    if (!passwordMatches) {
      throw AppError.unauthorized(RESPONSE_MESSAGES.INVALID_CREDENTIALS);
    }

    if (user.status === 'UNVERIFIED') {
      throw AppError.forbidden(RESPONSE_MESSAGES.ACCOUNT_UNVERIFIED);
    }

    if (user.status === 'SUSPENDED') {
      throw AppError.forbidden(RESPONSE_MESSAGES.ACCOUNT_SUSPENDED);
    }

    return this.createAuthenticatedSession(user);
  }

  public async refreshToken(rawRefreshToken: string | null): Promise<AuthLoginResult> {
    if (!rawRefreshToken) {
      throw AppError.unauthorized(RESPONSE_MESSAGES.INVALID_REFRESH_TOKEN);
    }

    const verifiedPayload = this.tokenService.verifyRefreshToken(rawRefreshToken);
    if (!verifiedPayload) {
      throw AppError.unauthorized(RESPONSE_MESSAGES.INVALID_REFRESH_TOKEN);
    }

    const tokenHash = this.tokenService.hashRefreshToken(rawRefreshToken);
    const storedToken = await this.refreshTokenRepository.findByTokenHash(tokenHash);
    const now = new Date();

    if (!storedToken) {
      throw AppError.unauthorized(RESPONSE_MESSAGES.INVALID_REFRESH_TOKEN);
    }

    // Revoked token reuse indicates replay or session compromise; revoke all active user sessions
    if (storedToken.revokedAt !== null) {
      await this.refreshTokenRepository.revokeAllForUser(storedToken.userId, now);
      throw AppError.unauthorized(RESPONSE_MESSAGES.INVALID_REFRESH_TOKEN);
    }

    if (storedToken.expiresAt.getTime() <= now.getTime()) {
      throw AppError.unauthorized(RESPONSE_MESSAGES.INVALID_REFRESH_TOKEN);
    }

    const user = await this.userRepository.findById(storedToken.userId);
    if (!user) {
      throw AppError.unauthorized(RESPONSE_MESSAGES.INVALID_REFRESH_TOKEN);
    }

    if (user.status === 'SUSPENDED') {
      await this.refreshTokenRepository.revokeAllForUser(user.id, now);
      throw AppError.forbidden(RESPONSE_MESSAGES.ACCOUNT_SUSPENDED);
    }

    if (
      verifiedPayload.tokenVersion !== undefined &&
      verifiedPayload.tokenVersion !== user.tokenVersion
    ) {
      await this.refreshTokenRepository.revokeAllForUser(user.id, now);
      throw AppError.unauthorized(RESPONSE_MESSAGES.INVALID_REFRESH_TOKEN);
    }

    const userDto = AuthMapper.toUserDto(user);
    const accessToken = this.tokenService.signAccessToken(
      userDto.id,
      userDto.email,
      user.tokenVersion,
    );
    const nextRefreshToken = this.tokenService.signRefreshToken(
      userDto.id,
      userDto.email,
      user.tokenVersion,
    );
    const nextTokenHash = this.tokenService.hashRefreshToken(nextRefreshToken);
    const refreshTokenMaxAgeMs = this.tokenService.getRefreshTokenMaxAgeMs();

    const rotated = await this.refreshTokenRepository.rotateToken({
      userId: user.id,
      expectedTokenVersion: user.tokenVersion,
      currentTokenHash: tokenHash,
      nextTokenHash,
      nextExpiresAt: new Date(now.getTime() + refreshTokenMaxAgeMs),
      now,
    });
    if (!rotated) {
      await this.refreshTokenRepository.revokeAllForUser(user.id, now);
      throw AppError.unauthorized(RESPONSE_MESSAGES.INVALID_REFRESH_TOKEN);
    }

    return {
      response: {
        user: userDto,
        accessToken,
      },
      refreshToken: nextRefreshToken,
      refreshTokenMaxAgeMs,
    };
  }

  public async logout(params: LogoutParams): Promise<void> {
    const now = new Date();
    const { refreshToken, accessToken, allSessions = false } = params;

    if (allSessions) {
      let userId: string | null = null;

      if (refreshToken) {
        const tokenHash = this.tokenService.hashRefreshToken(refreshToken);
        const storedToken = await this.refreshTokenRepository.findByTokenHash(tokenHash);
        if (storedToken) {
          userId = storedToken.userId;
        } else {
          userId = this.tokenService.verifyRefreshToken(refreshToken)?.sub ?? null;
        }
      }

      if (!userId && accessToken) {
        userId = this.tokenService.verifyAccessToken(accessToken)?.sub ?? null;
      }

      if (userId) {
        await this.refreshTokenRepository.revokeAllForUser(userId, now);
      }
      return;
    }

    if (refreshToken) {
      const tokenHash = this.tokenService.hashRefreshToken(refreshToken);
      await this.refreshTokenRepository.revokeByTokenHash(tokenHash, now);
    }
  }

  public async verifyOtp(input: VerifyOtpRequestDto): Promise<VerifyOtpResponseDto> {
    const purpose: OtpPurpose = input.purpose ?? 'EMAIL_VERIFICATION';
    const normalizedEmail = input.email.trim().toLowerCase();
    const user = await this.userRepository.findByEmail(normalizedEmail);

    if (!user) {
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
    const purpose: OtpPurpose = input.purpose ?? 'EMAIL_VERIFICATION';
    const normalizedEmail = input.email.trim().toLowerCase();
    const user = await this.userRepository.findByEmail(normalizedEmail);

    if (!user || user.status === 'SUSPENDED') {
      if (purpose === 'PASSWORD_RESET') {
        hashOtp('000000', env.otpHmacSecret);
        return;
      }
      if (user?.status === 'SUSPENDED') {
        throw AppError.forbidden(RESPONSE_MESSAGES.ACCOUNT_SUSPENDED);
      }
      return;
    }

    if (purpose === 'EMAIL_VERIFICATION' && user.status !== 'UNVERIFIED') {
      throw AppError.badRequest(RESPONSE_MESSAGES.ACCOUNT_NOT_PENDING_VERIFICATION);
    }

    await this.issueAndStoreOtp(user, purpose, env.otpResendCooldownSeconds);
  }

  public async forgotPassword(input: ForgotPasswordRequestDto): Promise<void> {
    const startedAt = process.hrtime.bigint();
    const minDurationMs = env.isTest
      ? TEST_MIN_FORGOT_PASSWORD_MS
      : APP_LIMITS.FORGOT_PASSWORD_MIN_RESPONSE_MS;

    try {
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
    } finally {
      await ensureMinimumResponseDuration(startedAt, minDurationMs);
    }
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

    if (existingUser) {
      throw AppError.conflict(RESPONSE_MESSAGES.EMAIL_ALREADY_EXISTS);
    }

    const hashedPassword = await this.passwordHasher.hash(input.password);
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

  private async createAuthenticatedSession(user: User): Promise<AuthLoginResult> {
    const userDto = AuthMapper.toUserDto(user);
    const accessToken = this.tokenService.signAccessToken(
      userDto.id,
      userDto.email,
      user.tokenVersion,
    );
    const refreshToken = this.tokenService.signRefreshToken(
      userDto.id,
      userDto.email,
      user.tokenVersion,
    );
    const refreshTokenMaxAgeMs = this.tokenService.getRefreshTokenMaxAgeMs();
    const now = new Date();

    const sessionRecord = await this.refreshTokenRepository.createLoginSession({
      userId: user.id,
      expectedPasswordHash: user.password,
      expectedTokenVersion: user.tokenVersion,
      tokenHash: this.tokenService.hashRefreshToken(refreshToken),
      expiresAt: new Date(now.getTime() + refreshTokenMaxAgeMs),
      now,
    });

    if (!sessionRecord) {
      throw AppError.unauthorized(RESPONSE_MESSAGES.INVALID_CREDENTIALS);
    }

    try {
      await this.refreshTokenRepository.deleteExpired(now);
    } catch (err) {
      logger.warn({ err }, 'Failed to clean up expired refresh token records');
    }

    return {
      response: {
        user: userDto,
        accessToken,
      },
      refreshToken,
      refreshTokenMaxAgeMs,
    };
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
