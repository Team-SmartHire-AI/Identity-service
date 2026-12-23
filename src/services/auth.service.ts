import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { RESPONSE_MESSAGES } from '../constants/index.js';
import type {
  AuthLoginResult,
  LoginRequestDto,
  RecruiterRegisterRequestDto,
  RegisterRequestDto,
  RegisterResponseDto,
  ResendOtpRequestDto,
  VerifyOtpRequestDto,
  VerifyOtpResponseDto,
} from '../dtos/auth.dto.js';
import { AppError } from '../errors/app.error.js';
import { AuthMapper } from '../mappers/auth.mapper.js';
import type { UserRole } from '../models/user.model.js';
import { InMemoryOtpRepository } from '../repositories/implementations/in-memory-otp.repository.js';
import type { IOtpRepository } from '../repositories/interfaces/otp.repository.interface.js';
import type { IUserRepository } from '../repositories/interfaces/user.repository.interface.js';
import { generateNumericOtp, hashOtp, verifyOtpHmac } from '../utils/otp.util.js';
import type { IAuthEventPublisher } from './interfaces/auth-event-publisher.interface.js';
import type { IAuthService } from './interfaces/auth.service.interface.js';
import type { IPasswordHasher } from './interfaces/password-hasher.interface.js';
import type { ITokenService } from './interfaces/token.service.interface.js';

export class AuthService implements IAuthService {
  constructor(
    private readonly userRepository: IUserRepository,
    private readonly passwordHasher: IPasswordHasher,
    private readonly tokenService: ITokenService,
    private readonly authEventPublisher?: IAuthEventPublisher,
    private readonly otpRepository: IOtpRepository = new InMemoryOtpRepository(),
  ) {}

  public async register(input: RegisterRequestDto): Promise<RegisterResponseDto> {
    return this.createAccount({
      name: input.fullName.trim(),
      email: input.email,
      password: input.password,
      role: 'CANDIDATE',
    });
  }

  public async registerRecruiter(
    input: RecruiterRegisterRequestDto,
  ): Promise<RegisterResponseDto> {
    return this.createAccount({
      name: input.companyName.trim(),
      email: input.email,
      password: input.password,
      role: 'RECRUITER',
    });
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

    await this.issueAndStoreOtp(user.id);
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

    if (this.authEventPublisher) {
      try {
        await this.authEventPublisher.publishUserRegistered(userDto);
      } catch (err) {
        logger.warn({ err, userId: userDto.id }, 'Failed to publish user.registered domain event');
      }
    }

    await this.issueAndStoreOtp(userDto.id);

    return { user: userDto };
  }

  private async issueAndStoreOtp(userId: string): Promise<void> {
    const otp = generateNumericOtp();
    const otpHash = hashOtp(otp, env.otpHmacSecret);
    const expiresAt = new Date(Date.now() + env.otpTtlSeconds * 1000);

    await this.otpRepository.replaceUserOtp({
      userId,
      otpHash,
      expiresAt,
    });

    try {
      await this.otpRepository.deleteExpired(new Date());
    } catch (err) {
      logger.warn({ err }, 'Failed to clean up expired OTP records');
    }
  }
}
