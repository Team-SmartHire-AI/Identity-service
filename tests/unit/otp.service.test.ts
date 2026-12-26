import { describe, expect, it, vi } from 'vitest';
import { env } from '../../src/config/env.js';
import { HTTP_STATUS, RESPONSE_MESSAGES } from '../../src/constants/index.js';
import { AuthService } from '../../src/services/auth.service.js';
import type { IAuthEventPublisher } from '../../src/services/interfaces/auth-event-publisher.interface.js';
import { ScryptPasswordHasher } from '../../src/services/password-hasher.service.js';
import { HmacTokenService } from '../../src/services/token.service.js';
import { hashOtp } from '../../src/utils/otp.util.js';
import { InMemoryOtpRepository } from '../repositories/in-memory-otp.repository.js';
import { InMemoryPasswordResetTokenRepository } from '../repositories/in-memory-password-reset-token.repository.js';
import { InMemoryRefreshTokenRepository } from '../repositories/in-memory-refresh-token.repository.js';
import { InMemoryUserRepository } from '../repositories/in-memory-user.repository.js';

function createOtpTestContext(options: { failEventPublish?: boolean } = {}) {
  const userRepository = new InMemoryUserRepository();
  const otpRepository = new InMemoryOtpRepository(userRepository);
  const refreshTokenRepository = new InMemoryRefreshTokenRepository(userRepository);
  const passwordResetTokenRepository = new InMemoryPasswordResetTokenRepository(
    userRepository,
    refreshTokenRepository,
  );
  const passwordHasher = new ScryptPasswordHasher();
  const tokenService = new HmacTokenService({
    accessSecret: 'test_access_secret_key_123456',
    refreshSecret: 'test_refresh_secret_key_123456',
    accessTtlSeconds: 900,
    refreshTtlSeconds: 604800,
  });

  const publisher: IAuthEventPublisher = {
    publishUserRegistered: vi.fn().mockResolvedValue(undefined),
    publishOtpEmailRequested: vi.fn().mockImplementation(async () => {
      if (options.failEventPublish) {
        throw new Error('RabbitMQ publish failed');
      }
    }),
    publishPasswordResetRequested: vi.fn().mockResolvedValue(undefined),
  };

  const authService = new AuthService(
    userRepository,
    otpRepository,
    passwordResetTokenRepository,
    refreshTokenRepository,
    passwordHasher,
    tokenService,
    publisher,
  );

  return {
    userRepository,
    otpRepository,
    authService,
    publisher,
  };
}

describe('AuthService Email OTP Verification', () => {
  it('generates and stores HMAC-hashed OTP on registration and verifies user to ACTIVE', async () => {
    const { authService, otpRepository, userRepository } = createOtpTestContext();

    const registered = await authService.registerRecruiter({
      companyName: 'Acme Corp',
      email: 'hr@acmecorp.com',
      password: 'Password@123',
    });

    expect(registered.user.status).toBe('UNVERIFIED');

    const storedOtp = await otpRepository.findLatestByUserId(registered.user.id);
    expect(storedOtp).not.toBeNull();
    expect(storedOtp?.otpHash).toMatch(/^[a-f0-9]{64}$/);

    // Seed a known OTP to verify HMAC verification and status transition
    await otpRepository.replaceUserOtpWithCooldown(
      {
        userId: registered.user.id,
        otpHash: hashOtp('654321', env.otpHmacSecret),
        expiresAt: new Date(Date.now() + 300_000),
      },
      0,
    );

    const verified = await authService.verifyOtp({
      email: 'HR@AcmeCorp.com',
      otp: '654321',
    });

    expect(verified.user.status).toBe('ACTIVE');

    const updatedUser = await userRepository.findById(registered.user.id);
    expect(updatedUser?.status).toBe('ACTIVE');
  });

  it('rejects incorrect OTP and increments failed attempts', async () => {
    const { authService, otpRepository } = createOtpTestContext();

    const registered = await authService.registerRecruiter({
      companyName: 'Acme Corp',
      email: 'hr@acmecorp.com',
      password: 'Password@123',
    });

    await otpRepository.replaceUserOtpWithCooldown(
      {
        userId: registered.user.id,
        otpHash: hashOtp('654321', env.otpHmacSecret),
        expiresAt: new Date(Date.now() + 300_000),
      },
      0,
    );

    await expect(
      authService.verifyOtp({ email: 'hr@acmecorp.com', otp: '000000' }),
    ).rejects.toMatchObject({
      statusCode: HTTP_STATUS.BAD_REQUEST,
      message: RESPONSE_MESSAGES.OTP_INVALID_OR_EXPIRED,
    });

    const otpRecord = await otpRepository.findLatestByUserId(registered.user.id);
    expect(otpRecord?.attempts).toBe(1);
  });

  it('rejects expired OTP records', async () => {
    const { authService, otpRepository, userRepository } = createOtpTestContext();
    const user = await userRepository.createUser({
      name: 'Acme Corp',
      email: 'expired@acmecorp.com',
      password: 'hashed-password',
      role: 'RECRUITER',
    });

    await otpRepository.replaceUserOtpWithCooldown(
      {
        userId: user.id,
        otpHash: hashOtp('123456', env.otpHmacSecret),
        expiresAt: new Date(Date.now() - 60_000),
      },
      0,
    );

    await expect(
      authService.verifyOtp({ email: 'expired@acmecorp.com', otp: '123456' }),
    ).rejects.toMatchObject({
      statusCode: HTTP_STATUS.BAD_REQUEST,
      message: RESPONSE_MESSAGES.OTP_INVALID_OR_EXPIRED,
    });
  });

  it('rejects when OTP record is missing', async () => {
    const { authService, userRepository } = createOtpTestContext();
    await userRepository.createUser({
      name: 'Acme Corp',
      email: 'missingotp@acmecorp.com',
      password: 'hashed-password',
      role: 'RECRUITER',
    });

    await expect(
      authService.verifyOtp({ email: 'missingotp@acmecorp.com', otp: '123456' }),
    ).rejects.toMatchObject({
      statusCode: HTTP_STATUS.BAD_REQUEST,
      message: RESPONSE_MESSAGES.OTP_INVALID_OR_EXPIRED,
    });
  });

  it('rejects OTP after maximum failed attempts', async () => {
    const { authService, otpRepository } = createOtpTestContext();
    const registered = await authService.registerRecruiter({
      companyName: 'Acme Corp',
      email: 'max@acmecorp.com',
      password: 'Password@123',
    });

    const otpRecord = await otpRepository.replaceUserOtpWithCooldown(
      {
        userId: registered.user.id,
        otpHash: hashOtp('654321', env.otpHmacSecret),
        expiresAt: new Date(Date.now() + 300_000),
      },
      0,
    );
    for (let i = 0; i < env.otpMaxAttempts; i += 1) {
      await otpRepository.incrementAttempts(otpRecord!.id);
    }

    await expect(
      authService.verifyOtp({ email: 'max@acmecorp.com', otp: '654321' }),
    ).rejects.toMatchObject({
      statusCode: HTTP_STATUS.TOO_MANY_REQUESTS,
      message: RESPONSE_MESSAGES.OTP_MAX_ATTEMPTS_EXCEEDED,
    });
  });

  it('prevents OTP reuse and concurrent verification consumption', async () => {
    const { authService, otpRepository } = createOtpTestContext();

    const registered = await authService.registerRecruiter({
      companyName: 'Acme Corp',
      email: 'concurrent@acmecorp.com',
      password: 'Password@123',
    });

    await otpRepository.replaceUserOtpWithCooldown(
      {
        userId: registered.user.id,
        otpHash: hashOtp('654321', env.otpHmacSecret),
        expiresAt: new Date(Date.now() + 300_000),
      },
      0,
    );

    const results = await Promise.allSettled([
      authService.verifyOtp({ email: 'concurrent@acmecorp.com', otp: '654321' }),
      authService.verifyOtp({ email: 'concurrent@acmecorp.com', otp: '654321' }),
    ]);

    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    const rejected = results.filter((r) => r.status === 'rejected');

    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);

    await expect(
      authService.verifyOtp({ email: 'concurrent@acmecorp.com', otp: '654321' }),
    ).rejects.toMatchObject({
      statusCode: HTTP_STATUS.BAD_REQUEST,
    });
  });

  it('resends OTP atomically, invalidates previous OTP, and enforces resend cooldown including concurrent requests', async () => {
    vi.useFakeTimers();
    try {
      const baseTime = new Date('2026-01-01T00:00:00.000Z');
      vi.setSystemTime(baseTime);

      const { authService, otpRepository } = createOtpTestContext();

      const registered = await authService.registerRecruiter({
        companyName: 'Acme Corp',
        email: 'resend@acmecorp.com',
        password: 'Password@123',
      });

      const firstRecord = await otpRepository.replaceUserOtpWithCooldown(
        {
          userId: registered.user.id,
          otpHash: hashOtp('111111', env.otpHmacSecret),
          expiresAt: new Date(Date.now() + 300_000),
        },
        0,
      );

      await expect(authService.resendOtp({ email: 'resend@acmecorp.com' })).rejects.toMatchObject({
        statusCode: HTTP_STATUS.TOO_MANY_REQUESTS,
        message: RESPONSE_MESSAGES.OTP_RESEND_COOLDOWN,
      });

      vi.setSystemTime(new Date(baseTime.getTime() + (env.otpResendCooldownSeconds + 1) * 1000));

      const concurrentResults = await Promise.allSettled([
        authService.resendOtp({ email: 'resend@acmecorp.com' }),
        authService.resendOtp({ email: 'resend@acmecorp.com' }),
      ]);

      const fulfilled = concurrentResults.filter((r) => r.status === 'fulfilled');
      const rejected = concurrentResults.filter((r) => r.status === 'rejected');
      expect(fulfilled).toHaveLength(1);
      expect(rejected).toHaveLength(1);
      if (rejected[0]?.status === 'rejected') {
        expect(rejected[0].reason).toMatchObject({
          statusCode: HTTP_STATUS.TOO_MANY_REQUESTS,
          message: RESPONSE_MESSAGES.OTP_RESEND_COOLDOWN,
        });
      }

      const latestAfterResend = await otpRepository.findLatestByUserId(registered.user.id);
      expect(latestAfterResend?.id).not.toBe(firstRecord!.id);

      await expect(
        authService.verifyOtp({ email: 'resend@acmecorp.com', otp: '111111' }),
      ).rejects.toMatchObject({
        statusCode: HTTP_STATUS.BAD_REQUEST,
      });
    } finally {
      vi.useRealTimers();
    }
  });

  it('handles event-publishing failures without failing registration and cleans up expired OTPs', async () => {
    const { authService, otpRepository, userRepository } = createOtpTestContext({
      failEventPublish: true,
    });

    const otherUser = await userRepository.createUser({
      name: 'Expired Holder',
      email: 'old@acmecorp.com',
      password: 'hashed-password',
      role: 'RECRUITER',
    });
    await otpRepository.replaceUserOtpWithCooldown(
      {
        userId: otherUser.id,
        otpHash: hashOtp('123456', env.otpHmacSecret),
        expiresAt: new Date(Date.now() - 10_000),
      },
      0,
    );

    const registered = await authService.registerRecruiter({
      companyName: 'Acme Corp',
      email: 'new@acmecorp.com',
      password: 'Password@123',
    });

    expect(registered.user.email).toBe('new@acmecorp.com');
    const expiredStillPresent = await otpRepository.findLatestByUserId(otherUser.id);
    expect(expiredStillPresent).toBeNull();
  });

  it('rolls back OTP consumption if user activation fails', async () => {
    const { authService, otpRepository, userRepository } = createOtpTestContext();
    const registered = await authService.registerRecruiter({
      companyName: 'Acme Corp',
      email: 'rollback@acmecorp.com',
      password: 'Password@123',
    });

    const otpRecord = await otpRepository.replaceUserOtpWithCooldown(
      {
        userId: registered.user.id,
        otpHash: hashOtp('654321', env.otpHmacSecret),
        expiresAt: new Date(Date.now() + 300_000),
      },
      0,
    );

    vi.spyOn(userRepository, 'markEmailVerified').mockRejectedValueOnce(
      new Error('DB activation error'),
    );

    await expect(
      authService.verifyOtp({ email: 'rollback@acmecorp.com', otp: '654321' }),
    ).rejects.toThrow('DB activation error');

    const latestOtp = await otpRepository.findLatestByUserId(registered.user.id);
    expect(latestOtp?.id).toBe(otpRecord!.id);
    expect(latestOtp?.consumedAt).toBeNull();
  });
});
