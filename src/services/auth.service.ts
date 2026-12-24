import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { LOG_MESSAGES, RESPONSE_MESSAGES } from '../constants/index.js';
import type {
  AuthLoginResult,
  ForgotPasswordRequestDto,
  LoginRequestDto,
  RegisterRequestDto,
  RegisterResponseDto,
  ResendOtpRequestDto,
  ResetPasswordRequestDto,
  VerifyOtpRequestDto,
  VerifyOtpResponseDto,
} from '../dtos/auth.dto.js';
import { AppError } from '../errors/app.error.js';
import { AuthMapper } from '../mappers/auth.mapper.js';
import type { User } from '../models/user.model.js';
import type { IOtpRepository } from '../repositories/interfaces/otp.repository.interface.js';
import type { IPasswordResetTokenRepository } from '../repositories/interfaces/password-reset-token.repository.interface.js';
import type { IUserRepository } from '../repositories/interfaces/user.repository.interface.js';
import {
  generateNumericOtp,
  generateResetToken,
  hashHmacSha256,
  hashOtp,
  verifyOtpHmac,
} from '../utils/otp.util.js';
import type { IAuthEventPublisher } from './interfaces/auth-event-publisher.interface.js';
import type { IAuthService } from './interfaces/auth.service.interface.js';
import type { IPasswordHasher } from './interfaces/password-hasher.interface.js';
import type { ITokenService } from './interfaces/token.service.interface.js';

export class AuthService implements IAuthService {
  constructor(
    private readonly userRepository: IUserRepository,
    private readonly otpRepository: IOtpRepository,
    private readonly passwordResetTokenRepository: IPasswordResetTokenRepository,
    private readonly passwordHasher: IPasswordHasher,
    private readonly tokenService: ITokenService,
    private readonly authEventPublisher?: IAuthEventPublisher,
  ) {}

  public async register(input: RegisterRequestDto): Promise<RegisterResponseDto> {
    const normalizedEmail = input.email.trim().toLowerCase();
    const existingUser = await this.userRepository.findByEmail(normalizedEmail);

    if (existingUser) {
      throw AppError.conflict(RESPONSE_MESSAGES.EMAIL_ALREADY_EXISTS);
    }

    const hashedPassword = await this.passwordHasher.hash(input.password);
    const createdUser = await this.userRepository.createUser({
      name: input.fullName.trim(),
      email: normalizedEmail,
      password: hashedPassword,
    });

    const userDto = AuthMapper.toUserDto(createdUser);

    await this.issueAndStoreOtp(createdUser);

    if (this.authEventPublisher) {
      try {
        await this.authEventPublisher.publishUserRegistered(userDto);
      } catch (err) {
        logger.warn({ err, userId: userDto.id }, LOG_MESSAGES.AUTH_EVENT_PUBLISH_FAILED);
      }
    }

    return { user: userDto };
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

    if (user.status === 'SUSPENDED') {
      throw AppError.forbidden(RESPONSE_MESSAGES.ACCOUNT_SUSPENDED);
    }

    const userDto = AuthMapper.toUserDto(user);
    const accessToken = this.tokenService.signAccessToken(userDto.id, userDto.email);
    const refreshToken = this.tokenService.signRefreshToken(userDto.id, userDto.email);

    return {
      response: {
        user: userDto,
        accessToken,
      },
      refreshToken,
      refreshTokenMaxAgeMs: this.tokenService.getRefreshTokenMaxAgeMs(),
    };
  }

  public async verifyOtp(input: VerifyOtpRequestDto): Promise<VerifyOtpResponseDto> {
    const normalizedEmail = input.email.trim().toLowerCase();
    const user = await this.userRepository.findByEmail(normalizedEmail);

    if (!user) {
      throw AppError.badRequest(RESPONSE_MESSAGES.OTP_INVALID_OR_EXPIRED);
    }

    if (user.status === 'SUSPENDED') {
      throw AppError.forbidden(RESPONSE_MESSAGES.ACCOUNT_SUSPENDED);
    }

    if (user.status !== 'UNVERIFIED') {
      throw AppError.badRequest(RESPONSE_MESSAGES.ACCOUNT_NOT_PENDING_VERIFICATION);
    }

    const otpRecord = await this.otpRepository.findLatestByUserId(user.id);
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

    const consumed = await this.otpRepository.consumeOtpIfValid(
      otpRecord.id,
      now,
      env.otpMaxAttempts,
    );
    if (!consumed) {
      throw AppError.badRequest(RESPONSE_MESSAGES.OTP_INVALID_OR_EXPIRED);
    }

    const verifiedUser = await this.userRepository.markEmailVerified(user.id);
    return {
      user: AuthMapper.toUserDto(verifiedUser ?? { ...user, status: 'ACTIVE' }),
    };
  }

  public async resendOtp(input: ResendOtpRequestDto): Promise<void> {
    const normalizedEmail = input.email.trim().toLowerCase();
    const user = await this.userRepository.findByEmail(normalizedEmail);

    if (!user) {
      return;
    }

    if (user.status === 'SUSPENDED') {
      throw AppError.forbidden(RESPONSE_MESSAGES.ACCOUNT_SUSPENDED);
    }

    if (user.status !== 'UNVERIFIED') {
      throw AppError.badRequest(RESPONSE_MESSAGES.ACCOUNT_NOT_PENDING_VERIFICATION);
    }

    const latestOtp = await this.otpRepository.findLatestByUserId(user.id);
    const now = new Date();
    if (
      latestOtp &&
      now.getTime() - latestOtp.createdAt.getTime() < env.otpResendCooldownSeconds * 1000
    ) {
      throw AppError.tooManyRequests(RESPONSE_MESSAGES.OTP_RESEND_COOLDOWN);
    }

    await this.issueAndStoreOtp(user);
  }

  public async forgotPassword(input: ForgotPasswordRequestDto): Promise<void> {
    const normalizedEmail = input.email.trim().toLowerCase();
    const user = await this.userRepository.findByEmail(normalizedEmail);

    if (!user || user.status === 'SUSPENDED') {
      return;
    }

    const latestToken = await this.passwordResetTokenRepository.findLatestByUserId(user.id);
    const now = new Date();
    if (
      latestToken &&
      now.getTime() - latestToken.createdAt.getTime() < env.passwordResetCooldownSeconds * 1000
    ) {
      throw AppError.tooManyRequests(RESPONSE_MESSAGES.PASSWORD_RESET_COOLDOWN);
    }

    const resetToken = generateResetToken();
    const tokenHash = hashHmacSha256(resetToken, env.passwordResetHmacSecret);
    const expiresAt = new Date(Date.now() + env.passwordResetTtlSeconds * 1000);

    await this.passwordResetTokenRepository.replaceUserToken({
      userId: user.id,
      tokenHash,
      expiresAt,
    });

    try {
      await this.passwordResetTokenRepository.deleteExpired(new Date());
    } catch (err) {
      logger.warn({ err }, 'Failed to clean up expired password reset token records');
    }

    if (this.authEventPublisher) {
      const resetUrl = `${env.frontendUrl}/reset-password?token=${encodeURIComponent(resetToken)}`;
      try {
        await this.authEventPublisher.publishPasswordResetRequested({
          userId: user.id,
          email: user.email,
          name: user.name,
          resetToken,
          resetUrl,
          expiresAt: expiresAt.toISOString(),
          purpose: 'PASSWORD_RESET',
        });
      } catch (err) {
        logger.warn({ err, userId: user.id }, LOG_MESSAGES.PASSWORD_RESET_EVENT_PUBLISH_FAILED);
      }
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

    const consumed = await this.passwordResetTokenRepository.consumeTokenIfValid(
      tokenRecord.id,
      now,
    );
    if (!consumed) {
      throw AppError.badRequest(RESPONSE_MESSAGES.PASSWORD_RESET_TOKEN_INVALID);
    }

    const hashedPassword = await this.passwordHasher.hash(input.newPassword);
    await this.userRepository.updatePassword(user.id, hashedPassword);
  }

  private async issueAndStoreOtp(user: User): Promise<void> {
    const otp = generateNumericOtp();
    const otpHash = hashOtp(otp, env.otpHmacSecret);
    const expiresAt = new Date(Date.now() + env.otpTtlSeconds * 1000);

    await this.otpRepository.replaceUserOtp({
      userId: user.id,
      otpHash,
      expiresAt,
    });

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
          purpose: 'EMAIL_VERIFICATION',
        });
      } catch (err) {
        logger.warn({ err, userId: user.id }, LOG_MESSAGES.OTP_EVENT_PUBLISH_FAILED);
      }
    }
  }
}
