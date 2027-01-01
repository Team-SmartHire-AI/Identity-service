import { LoginSessionService } from '../../src/services/login-session.service.js';
import { describe, expect, it, vi } from 'vitest';
import { env } from '../../src/config/env.js';
import { HTTP_STATUS } from '../../src/constants/index.js';
import { AppError } from '../../src/errors/app.error.js';
import { InMemoryOtpRepository } from '../repositories/in-memory-otp.repository.js';
import { InMemoryPasswordResetTokenRepository } from '../repositories/in-memory-password-reset-token.repository.js';
import { InMemoryRefreshTokenRepository } from '../repositories/in-memory-refresh-token.repository.js';
import { InMemoryUserRepository } from '../repositories/in-memory-user.repository.js';
import { AuthService } from '../../src/services/auth.service.js';
import type { IAuthEventPublisher } from '../../src/services/interfaces/auth-event-publisher.interface.js';
import { ScryptPasswordHasher } from '../../src/services/password-hasher.service.js';
import { HmacTokenService } from '../../src/services/token.service.js';

function createTestAuthService(
  publishUserRegistered = vi.fn().mockResolvedValue(undefined),
  publishOtpEmailRequested = vi.fn().mockResolvedValue(undefined),
  publishPasswordResetRequested = vi.fn().mockResolvedValue(undefined),
) {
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
    publishUserRegistered,
    publishOtpEmailRequested,
    publishPasswordResetRequested,
  };

  return {
    userRepository,
    otpRepository,
    passwordResetTokenRepository,
    refreshTokenRepository,
    passwordHasher,
    tokenService,
    authService: new AuthService(
      userRepository,
      otpRepository,
      passwordResetTokenRepository,
      new LoginSessionService(userRepository, refreshTokenRepository, tokenService),
      passwordHasher,
      publisher,
    ),
    publishUserRegistered,
    publishOtpEmailRequested,
    publishPasswordResetRequested,
  };
}

describe('AuthService', () => {
  it('registers a new candidate, hashes the password, stores OTP, publishes events, and omits password from DTO', async () => {
    const { authService, userRepository, otpRepository, publishOtpEmailRequested } =
      createTestAuthService();

    const result = await authService.register({
      fullName: '  Jane Doe ',
      email: 'JANE@Example.com ',
      password: 'Password1',
      role: 'candidate',
    });

    expect(result.user.name).toBe('Jane Doe');
    expect(result.user.email).toBe('jane@example.com');
    expect(result.user.role).toBe('CANDIDATE');
    expect(result.user.status).toBe('UNVERIFIED');
    expect(result.user).not.toHaveProperty('password');
    expect(publishOtpEmailRequested).toHaveBeenCalledTimes(1);

    const otpEvent = publishOtpEmailRequested.mock.calls[0]?.[0] as {
      email: string;
      otp: string;
      purpose: string;
    };
    expect(otpEvent.email).toBe('jane@example.com');
    expect(otpEvent.otp).toMatch(/^\d{6}$/);
    expect(otpEvent.purpose).toBe('EMAIL_VERIFICATION');

    const persisted = await userRepository.findByEmail('jane@example.com');
    expect(persisted).not.toBeNull();
    expect(persisted?.password).not.toBe('Password1');

    const persistedOtp = await otpRepository.findLatestByUserId(result.user.id);
    expect(persistedOtp).not.toBeNull();
    expect(persistedOtp?.attempts).toBe(0);
    expect(persistedOtp?.consumedAt).toBeNull();
  });

  it('verifies valid OTP, updates user to ACTIVE, consumes OTP, and prevents reuse', async () => {
    const { authService, otpRepository, publishOtpEmailRequested } = createTestAuthService();

    const { user } = await authService.register({
      fullName: 'Jane Doe',
      email: 'jane@example.com',
      password: 'Password1',
    });

    const otp = (publishOtpEmailRequested.mock.calls[0]?.[0] as { otp: string }).otp;
    const verified = await authService.verifyOtp({ email: 'JANE@example.com', otp });

    expect(verified.user.status).toBe('ACTIVE');
    const latestOtp = await otpRepository.findLatestByUserId(user.id);
    expect(latestOtp?.consumedAt).toBeInstanceOf(Date);

    await expect(authService.verifyOtp({ email: 'jane@example.com', otp })).rejects.toMatchObject({
      statusCode: HTTP_STATUS.BAD_REQUEST,
    });
  });

  it('increments attempts on wrong OTP and blocks after max attempts', async () => {
    const { authService, publishOtpEmailRequested } = createTestAuthService();

    await authService.register({
      fullName: 'Jane Doe',
      email: 'jane@example.com',
      password: 'Password1',
    });

    const issuedOtp = (publishOtpEmailRequested.mock.calls[0]?.[0] as { otp: string }).otp;
    const wrongOtp = issuedOtp === '000000' ? '999999' : '000000';

    for (let i = 0; i < env.otpMaxAttempts; i += 1) {
      await expect(
        authService.verifyOtp({ email: 'jane@example.com', otp: wrongOtp }),
      ).rejects.toMatchObject({
        statusCode: HTTP_STATUS.BAD_REQUEST,
      });
    }

    await expect(
      authService.verifyOtp({ email: 'jane@example.com', otp: issuedOtp }),
    ).rejects.toMatchObject({
      statusCode: HTTP_STATUS.TOO_MANY_REQUESTS,
    });
  });

  it('resends OTP after cooldown with non-enumerable cooldown handling and invalidates previous OTP', async () => {
    const { authService, otpRepository, publishOtpEmailRequested } = createTestAuthService();

    const { user } = await authService.register({
      fullName: 'Jane Doe',
      email: 'jane@example.com',
      password: 'Password1',
    });

    const firstOtp = (publishOtpEmailRequested.mock.calls[0]?.[0] as { otp: string }).otp;

    // Resend during cooldown resolves uniformly without issuing or publishing a duplicate OTP
    await expect(authService.resendOtp({ email: 'jane@example.com' })).resolves.toBeUndefined();
    expect(publishOtpEmailRequested).toHaveBeenCalledTimes(1);

    // Unregistered email resolves identically with comparable timing
    const tUnknownStart = Date.now();
    await expect(authService.resendOtp({ email: 'missing@example.com' })).resolves.toBeUndefined();
    expect(Date.now() - tUnknownStart).toBeGreaterThanOrEqual(15);

    const firstRecord = await otpRepository.findLatestByUserId(user.id);
    expect(firstRecord).not.toBeNull();
    await otpRepository.update(firstRecord!.id, {
      createdAt: new Date(Date.now() - (env.otpResendCooldownSeconds + 5) * 1000),
    });

    await authService.resendOtp({ email: 'JANE@example.com' });
    expect(publishOtpEmailRequested).toHaveBeenCalledTimes(2);

    const updatedFirst = await otpRepository.findById(firstRecord!.id);
    expect(updatedFirst?.consumedAt).toBeInstanceOf(Date);

    const secondOtp = (publishOtpEmailRequested.mock.calls[1]?.[0] as { otp: string }).otp;
    if (firstOtp !== secondOtp) {
      await expect(
        authService.verifyOtp({ email: 'jane@example.com', otp: firstOtp }),
      ).rejects.toMatchObject({
        statusCode: HTTP_STATUS.BAD_REQUEST,
      });
    }

    const verified = await authService.verifyOtp({ email: 'jane@example.com', otp: secondOtp });
    expect(verified.user.status).toBe('ACTIVE');
  });

  it('rejects duplicate email registration with 409 CONFLICT', async () => {
    const { authService, userRepository } = createTestAuthService();

    const registered = await authService.register({
      fullName: 'Jane Doe',
      email: 'jane@example.com',
      password: 'Password1',
    });
    await userRepository.markEmailVerified(registered.user.id);

    await expect(
      authService.register({
        fullName: 'Jane Two',
        email: 'JANE@example.com',
        password: 'Password1',
      }),
    ).rejects.toMatchObject({
      statusCode: HTTP_STATUS.CONFLICT,
    });
  });

  it('allows re-registration for UNVERIFIED accounts, updates details, and issues a new OTP', async () => {
    const { authService, publishOtpEmailRequested } = createTestAuthService();

    await authService.register({
      fullName: 'Jane Old',
      email: 'jane@example.com',
      password: 'OldPassword1',
    });
    const firstOtp = (publishOtpEmailRequested.mock.calls.at(-1)?.[0] as { otp?: string })?.otp;
    expect(firstOtp).toBeDefined();

    const reregistered = await authService.register({
      fullName: 'Jane Updated',
      email: 'JANE@example.com',
      password: 'NewPassword1',
    });

    expect(reregistered.user.name).toBe('Jane Updated');
    expect(reregistered.user.status).toBe('UNVERIFIED');

    const latestOtp = (publishOtpEmailRequested.mock.calls.at(-1)?.[0] as { otp?: string })?.otp;
    expect(latestOtp).toBeDefined();

    await expect(
      authService.verifyOtp({
        email: 'jane@example.com',
        otp: firstOtp!,
        purpose: 'EMAIL_VERIFICATION',
      }),
    ).rejects.toMatchObject({
      statusCode: HTTP_STATUS.BAD_REQUEST,
    });

    const verified = await authService.verifyOtp({
      email: 'jane@example.com',
      otp: latestOtp!,
      purpose: 'EMAIL_VERIFICATION',
    });
    expect(verified.user.status).toBe('ACTIVE');

    const loginResult = await authService.login({
      email: 'jane@example.com',
      password: 'NewPassword1',
    });
    expect(loginResult.response.user.name).toBe('Jane Updated');
  });

  it('rejects UNVERIFIED accounts on login with 403 FORBIDDEN and allows login after verification', async () => {
    const { authService, userRepository } = createTestAuthService();

    const registered = await authService.register({
      fullName: 'Jane Doe',
      email: 'jane@example.com',
      password: 'Password1',
    });

    await expect(
      authService.login({
        email: 'JANE@example.com',
        password: 'Password1',
      }),
    ).rejects.toMatchObject({
      statusCode: HTTP_STATUS.FORBIDDEN,
    });

    await userRepository.markEmailVerified(registered.user.id);

    const loginResult = await authService.login({
      email: 'JANE@example.com',
      password: 'Password1',
    });

    expect(loginResult.response.user.email).toBe('jane@example.com');
    expect(loginResult.response.user.status).toBe('ACTIVE');
    expect(loginResult.response.accessToken.split('.')).toHaveLength(3);
    expect(loginResult.refreshToken.split('.')).toHaveLength(3);
    expect(loginResult.refreshTokenMaxAgeMs).toBe(604800 * 1000);
  });

  it('rejects invalid credentials with 401 UNAUTHORIZED', async () => {
    const { authService, userRepository } = createTestAuthService();

    const registered = await authService.register({
      fullName: 'Jane Doe',
      email: 'jane@example.com',
      password: 'Password1',
    });
    await userRepository.markEmailVerified(registered.user.id);

    await expect(
      authService.login({
        email: 'jane@example.com',
        password: 'WrongPassword1',
      }),
    ).rejects.toMatchObject({
      statusCode: HTTP_STATUS.UNAUTHORIZED,
    });
  });

  it('rejects suspended accounts with 403 FORBIDDEN', async () => {
    const { authService, userRepository, passwordHasher } = createTestAuthService();
    const hashedPassword = await passwordHasher.hash('Password1');
    await userRepository.createUser({
      name: 'Suspended User',
      email: 'suspended@example.com',
      password: hashedPassword,
      status: 'SUSPENDED',
    });

    await expect(
      authService.login({
        email: 'suspended@example.com',
        password: 'Password1',
      }),
    ).rejects.toBeInstanceOf(AppError);

    await expect(
      authService.login({
        email: 'suspended@example.com',
        password: 'Password1',
      }),
    ).rejects.toMatchObject({
      statusCode: HTTP_STATUS.FORBIDDEN,
    });
  });

  it('returns uniform non-enumerable response with comparable timing on forgotPassword and resets password via OTP', async () => {
    const { authService, otpRepository, userRepository, passwordHasher, publishOtpEmailRequested } =
      createTestAuthService();

    const suspendedPassword = await passwordHasher.hash('Password1');
    await userRepository.createUser({
      name: 'Suspended User',
      email: 'suspended@example.com',
      password: suspendedPassword,
      status: 'SUSPENDED',
    });

    const tUnknownStart = Date.now();
    await expect(
      authService.forgotPassword({ email: 'unknown@example.com' }),
    ).resolves.toBeUndefined();
    const unknownElapsedMs = Date.now() - tUnknownStart;

    const tSuspendedStart = Date.now();
    await expect(
      authService.forgotPassword({ email: 'suspended@example.com' }),
    ).resolves.toBeUndefined();
    const suspendedElapsedMs = Date.now() - tSuspendedStart;

    expect(unknownElapsedMs).toBeGreaterThanOrEqual(15);
    expect(suspendedElapsedMs).toBeGreaterThanOrEqual(15);
    expect(publishOtpEmailRequested).not.toHaveBeenCalled();

    const { user } = await authService.register({
      fullName: 'Jane Doe',
      email: 'jane@example.com',
      password: 'Password1',
    });
    await userRepository.markEmailVerified(user.id);

    const tValidStart = Date.now();
    await authService.forgotPassword({ email: 'JANE@example.com' });
    const validElapsedMs = Date.now() - tValidStart;
    expect(validElapsedMs).toBeGreaterThanOrEqual(15);
    expect(publishOtpEmailRequested).toHaveBeenCalledTimes(2);

    const forgotOtpPayload = publishOtpEmailRequested.mock.calls[1]?.[0] as {
      email: string;
      otp: string;
      purpose: string;
    };
    expect(forgotOtpPayload.email).toBe('jane@example.com');
    expect(forgotOtpPayload.purpose).toBe('PASSWORD_RESET');
    expect(forgotOtpPayload.otp).toMatch(/^\d{6}$/);

    // Repeat forgot-password during cooldown returns uniformly without leaking cooldown or publishing duplicate OTP
    await expect(
      authService.forgotPassword({ email: 'jane@example.com' }),
    ).resolves.toBeUndefined();
    expect(publishOtpEmailRequested).toHaveBeenCalledTimes(2);

    // Unknown/suspended email resendOtp(PASSWORD_RESET) also returns silently without leaking existence
    await expect(
      authService.resendOtp({ email: 'missing@example.com', purpose: 'PASSWORD_RESET' }),
    ).resolves.toBeUndefined();
    await expect(
      authService.resendOtp({ email: 'suspended@example.com', purpose: 'PASSWORD_RESET' }),
    ).resolves.toBeUndefined();

    // Advance createdAt past cooldown and verify resendOtp(PASSWORD_RESET) invalidates first OTP
    const firstOtpRecord = await otpRepository.findLatestByUserId(user.id, 'PASSWORD_RESET');
    await otpRepository.update(firstOtpRecord!.id, {
      createdAt: new Date(Date.now() - (env.otpResendCooldownSeconds + 5) * 1000),
    });

    await authService.resendOtp({ email: 'jane@example.com', purpose: 'PASSWORD_RESET' });
    expect(publishOtpEmailRequested).toHaveBeenCalledTimes(3);
    const secondOtpPayload = publishOtpEmailRequested.mock.calls[2]?.[0] as {
      otp: string;
    };

    if (forgotOtpPayload.otp !== secondOtpPayload.otp) {
      await expect(
        authService.verifyOtp({
          email: 'jane@example.com',
          otp: forgotOtpPayload.otp,
          purpose: 'PASSWORD_RESET',
        }),
      ).rejects.toMatchObject({ statusCode: HTTP_STATUS.BAD_REQUEST });
    }

    const otpVerifyResult = await authService.verifyOtp({
      email: 'jane@example.com',
      otp: secondOtpPayload.otp,
      purpose: 'PASSWORD_RESET',
    });
    expect(otpVerifyResult.resetToken).toBeTruthy();

    // Reset password updates credentials and invalidates prior sessions
    await authService.resetPassword({
      token: otpVerifyResult.resetToken!,
      newPassword: 'NewPassword1',
    });

    await expect(
      authService.login({ email: 'jane@example.com', password: 'Password1' }),
    ).rejects.toMatchObject({ statusCode: HTTP_STATUS.UNAUTHORIZED });

    const loginResult = await authService.login({
      email: 'jane@example.com',
      password: 'NewPassword1',
    });
    expect(loginResult.response.user.email).toBe('jane@example.com');

    // Token reuse fails
    await expect(
      authService.resetPassword({
        token: otpVerifyResult.resetToken!,
        newPassword: 'AnotherPassword1',
      }),
    ).rejects.toMatchObject({ statusCode: HTTP_STATUS.BAD_REQUEST });
  });

  it('prevents concurrent resetPassword consumption with the same token and rolls back on failure', async () => {
    const { authService, passwordResetTokenRepository, userRepository, publishOtpEmailRequested } =
      createTestAuthService();

    const { user } = await authService.register({
      fullName: 'Jane Doe',
      email: 'concurrent.reset@example.com',
      password: 'Password1',
    });
    await userRepository.markEmailVerified(user.id);

    await authService.forgotPassword({ email: 'concurrent.reset@example.com' });
    const resetOtp = (publishOtpEmailRequested.mock.calls[1]?.[0] as { otp: string }).otp;
    const { resetToken } = await authService.verifyOtp({
      email: 'concurrent.reset@example.com',
      otp: resetOtp,
      purpose: 'PASSWORD_RESET',
    });

    vi.spyOn(userRepository, 'updatePassword').mockRejectedValueOnce(
      new Error('DB password update error'),
    );

    await expect(
      authService.resetPassword({
        token: resetToken!,
        newPassword: 'NewPassword1',
      }),
    ).rejects.toThrow('DB password update error');

    const latestTokenAfterFailure = await passwordResetTokenRepository.findLatestByUserId(user.id);
    expect(latestTokenAfterFailure?.consumedAt).toBeNull();

    const concurrentResults = await Promise.allSettled([
      authService.resetPassword({ token: resetToken!, newPassword: 'NewPassword1' }),
      authService.resetPassword({ token: resetToken!, newPassword: 'OtherPassword1' }),
    ]);

    expect(concurrentResults.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(concurrentResults.filter((r) => r.status === 'rejected')).toHaveLength(1);

    const expectedPassword =
      concurrentResults[0]?.status === 'fulfilled' ? 'NewPassword1' : 'OtherPassword1';
    const rejectedPassword =
      expectedPassword === 'NewPassword1' ? 'OtherPassword1' : 'NewPassword1';

    await expect(
      authService.login({ email: 'concurrent.reset@example.com', password: rejectedPassword }),
    ).rejects.toMatchObject({ statusCode: HTTP_STATUS.UNAUTHORIZED });

    const loginResult = await authService.login({
      email: 'concurrent.reset@example.com',
      password: expectedPassword,
    });
    expect(loginResult.response.user.id).toBe(user.id);
  });

  it('prevents concurrent login or refresh from leaving an active session across a password reset', async () => {
    const {
      authService,
      otpRepository,
      userRepository,
      refreshTokenRepository,
      passwordHasher,
      publishOtpEmailRequested,
    } = createTestAuthService();

    const { user } = await authService.register({
      fullName: 'Race Candidate',
      email: 'race.session@example.com',
      password: 'Password1',
    });
    await userRepository.markEmailVerified(user.id);

    const preResetSession = await authService.login({
      email: 'race.session@example.com',
      password: 'Password1',
    });

    // Case 1: Login verifies old password just as resetPassword commits -> createLoginSession must reject stale credentials
    await authService.forgotPassword({ email: 'race.session@example.com' });
    const otp1 = (publishOtpEmailRequested.mock.calls[1]?.[0] as { otp: string }).otp;
    const { resetToken: resetToken1 } = await authService.verifyOtp({
      email: 'race.session@example.com',
      otp: otp1,
      purpose: 'PASSWORD_RESET',
    });

    const originalVerify = passwordHasher.verify.bind(passwordHasher);
    let releaseStaleLogin!: () => void;
    const staleLoginGate = new Promise<void>((resolve) => {
      releaseStaleLogin = resolve;
    });
    vi.spyOn(passwordHasher, 'verify').mockImplementationOnce(async (plain, hash) => {
      const matched = await originalVerify(plain, hash);
      await staleLoginGate;
      return matched;
    });

    const staleLoginPromise = authService.login({
      email: 'race.session@example.com',
      password: 'Password1',
    });
    await authService.resetPassword({ token: resetToken1!, newPassword: 'NewPassword1' });
    releaseStaleLogin();

    await expect(staleLoginPromise).rejects.toMatchObject({
      statusCode: HTTP_STATUS.UNAUTHORIZED,
    });
    await expect(authService.refreshToken(preResetSession.refreshToken)).rejects.toMatchObject({
      statusCode: HTTP_STATUS.UNAUTHORIZED,
    });

    const userAfterReset1 = await userRepository.findById(user.id);
    expect(userAfterReset1?.tokenVersion).toBe(2);
    expect(
      (await refreshTokenRepository.findAll()).filter(
        (t) => t.userId === user.id && t.revokedAt === null,
      ),
    ).toHaveLength(0);

    // Case 2: Concurrent refreshToken vs resetPassword never leaves a surviving active rotated session
    const secondSession = await authService.login({
      email: 'race.session@example.com',
      password: 'NewPassword1',
    });

    const firstResetOtpRecord = await otpRepository.findLatestByUserId(user.id, 'PASSWORD_RESET');
    await otpRepository.update(firstResetOtpRecord!.id, {
      createdAt: new Date(Date.now() - (env.otpResendCooldownSeconds + 5) * 1000),
    });
    await authService.forgotPassword({ email: 'race.session@example.com' });

    const otp2 = (publishOtpEmailRequested.mock.calls[2]?.[0] as { otp: string }).otp;
    const { resetToken: resetToken2 } = await authService.verifyOtp({
      email: 'race.session@example.com',
      otp: otp2,
      purpose: 'PASSWORD_RESET',
    });

    const [refreshRaceResult, secondResetResult] = await Promise.allSettled([
      authService.refreshToken(secondSession.refreshToken),
      authService.resetPassword({ token: resetToken2!, newPassword: 'FinalPassword1' }),
    ]);

    expect(secondResetResult.status).toBe('fulfilled');
    if (refreshRaceResult.status === 'fulfilled') {
      await expect(
        authService.refreshToken(refreshRaceResult.value.refreshToken),
      ).rejects.toMatchObject({ statusCode: HTTP_STATUS.UNAUTHORIZED });
    }

    const userAfterReset2 = await userRepository.findById(user.id);
    expect(userAfterReset2?.tokenVersion).toBe(3);
    expect(
      (await refreshTokenRepository.findAll()).filter(
        (t) => t.userId === user.id && t.revokedAt === null,
      ),
    ).toHaveLength(0);
  });

  it('rotates refresh tokens on refresh and invalidates tokens on logout and reuse', async () => {
    const { authService, userRepository, refreshTokenRepository, tokenService } =
      createTestAuthService();

    const registered = await authService.register({
      fullName: 'Jane Doe',
      email: 'jane@example.com',
      password: 'Password1',
    });
    await userRepository.markEmailVerified(registered.user.id);

    const firstLogin = await authService.login({
      email: 'jane@example.com',
      password: 'Password1',
    });
    const secondLogin = await authService.login({
      email: 'jane@example.com',
      password: 'Password1',
    });

    const rotated = await authService.refreshToken(firstLogin.refreshToken);
    expect(rotated.refreshToken).not.toBe(firstLogin.refreshToken);
    expect(rotated.response.accessToken.split('.')).toHaveLength(3);

    // Reusing an already-rotated token triggers replay detection and revokes its successor
    await expect(authService.refreshToken(firstLogin.refreshToken)).rejects.toMatchObject({
      statusCode: HTTP_STATUS.UNAUTHORIZED,
    });
    await expect(authService.refreshToken(rotated.refreshToken)).rejects.toMatchObject({
      statusCode: HTTP_STATUS.UNAUTHORIZED,
    });
    await authService.logout({ refreshToken: firstLogin.refreshToken, allSessions: true });
    await expect(authService.refreshToken(secondLogin.refreshToken)).resolves.toBeDefined();

    // Fresh login + logout invalidates the active session token
    const freshLogin = await authService.login({
      email: 'jane@example.com',
      password: 'Password1',
    });
    await authService.logout({ refreshToken: freshLogin.refreshToken });

    const storedAfterLogout = await refreshTokenRepository.findByTokenHash(
      tokenService.hashRefreshToken(freshLogin.refreshToken),
    );
    expect(storedAfterLogout?.revokedAt).toBeInstanceOf(Date);
    await expect(authService.refreshToken(freshLogin.refreshToken)).rejects.toMatchObject({
      statusCode: HTTP_STATUS.UNAUTHORIZED,
    });

    // Logout with allSessions revokes multiple active sessions at once
    const sessionA = await authService.login({ email: 'jane@example.com', password: 'Password1' });
    const sessionB = await authService.login({ email: 'jane@example.com', password: 'Password1' });
    await authService.logout({ refreshToken: sessionA.refreshToken, allSessions: true });

    await expect(authService.refreshToken(sessionA.refreshToken)).rejects.toMatchObject({
      statusCode: HTTP_STATUS.UNAUTHORIZED,
    });
    await expect(authService.refreshToken(sessionB.refreshToken)).rejects.toMatchObject({
      statusCode: HTTP_STATUS.UNAUTHORIZED,
    });

    // Concurrent refresh with the same token allows at most one rotation and preserves the winning rotation
    const concurrentSession = await authService.login({
      email: 'jane@example.com',
      password: 'Password1',
    });
    const concurrentRefreshResults = await Promise.allSettled([
      authService.refreshToken(concurrentSession.refreshToken),
      authService.refreshToken(concurrentSession.refreshToken),
    ]);
    expect(concurrentRefreshResults.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(concurrentRefreshResults.filter((r) => r.status === 'rejected')).toHaveLength(1);
    const winningRotation = concurrentRefreshResults.find(
      (r): r is PromiseFulfilledResult<Awaited<ReturnType<typeof authService.refreshToken>>> =>
        r.status === 'fulfilled',
    );
    await expect(
      authService.refreshToken(winningRotation!.value.refreshToken),
    ).resolves.toBeDefined();
  });

  it('registers a recruiter with RECRUITER role, UNVERIFIED status, hashed password, and publishes OTP event', async () => {
    const { authService, userRepository, passwordHasher, publishOtpEmailRequested } =
      createTestAuthService();

    const result = await authService.registerRecruiter({
      companyName: '  Acme Corp  ',
      email: 'HR@AcmeCorp.com ',
      password: 'Password@123',
    });

    expect(result.user).toMatchObject({
      name: 'Acme Corp',
      email: 'hr@acmecorp.com',
      role: 'RECRUITER',
      status: 'UNVERIFIED',
    });
    expect(result.user).not.toHaveProperty('password');
    expect(publishOtpEmailRequested).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: result.user.id,
        email: result.user.email,
        name: result.user.name,
        otp: expect.stringMatching(/^\d{6}$/),
        purpose: 'EMAIL_VERIFICATION',
      }),
    );

    const persisted = await userRepository.findByEmail('hr@acmecorp.com');
    expect(persisted).not.toBeNull();
    expect(persisted?.password).not.toBe('Password@123');
    expect(await passwordHasher.verify('Password@123', persisted!.password)).toBe(true);
  });

  it('rejects duplicate recruiter email with 409 CONFLICT', async () => {
    const { authService, userRepository } = createTestAuthService();

    const registered = await authService.registerRecruiter({
      companyName: 'Acme Corp',
      email: 'hr@acmecorp.com',
      password: 'Password@123',
    });
    await userRepository.markEmailVerified(registered.user.id);

    await expect(
      authService.registerRecruiter({
        companyName: 'Acme Two',
        email: 'HR@AcmeCorp.com',
        password: 'Password@123',
      }),
    ).rejects.toMatchObject({
      statusCode: HTTP_STATUS.CONFLICT,
    });
  });

  it('propagates password hashing and user creation failures', async () => {
    const {
      userRepository,
      otpRepository,
      passwordResetTokenRepository,
      refreshTokenRepository,
      passwordHasher,
      tokenService,
    } = createTestAuthService();

    vi.spyOn(passwordHasher, 'hash').mockRejectedValueOnce(new Error('Hash failure'));
    const service = new AuthService(
      userRepository,
      otpRepository,
      passwordResetTokenRepository,
      new LoginSessionService(userRepository, refreshTokenRepository, tokenService),
      passwordHasher,
    );

    await expect(
      service.registerRecruiter({
        companyName: 'Acme Corp',
        email: 'hr@acmecorp.com',
        password: 'Password@123',
      }),
    ).rejects.toThrow('Hash failure');

    vi.spyOn(userRepository, 'createUser').mockRejectedValueOnce(new Error('DB write failure'));

    await expect(
      service.registerRecruiter({
        companyName: 'Acme Corp',
        email: 'hr2@acmecorp.com',
        password: 'Password@123',
      }),
    ).rejects.toThrow('DB write failure');
  });
});
