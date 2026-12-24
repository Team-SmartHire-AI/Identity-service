import { describe, expect, it, vi } from 'vitest';
import { HTTP_STATUS } from '../../src/constants/index.js';
import { AppError } from '../../src/errors/app.error.js';
import { InMemoryOtpRepository } from '../../src/repositories/implementations/in-memory-otp.repository.js';
import { InMemoryUserRepository } from '../../src/repositories/implementations/in-memory-user.repository.js';
import { AuthService } from '../../src/services/auth.service.js';
import type { IAuthEventPublisher } from '../../src/services/interfaces/auth-event-publisher.interface.js';
import { ScryptPasswordHasher } from '../../src/services/password-hasher.service.js';
import { HmacTokenService } from '../../src/services/token.service.js';

function createTestAuthService(publishOtpRequested = vi.fn().mockResolvedValue(undefined)) {
  const userRepository = new InMemoryUserRepository();
  const otpRepository = new InMemoryOtpRepository(userRepository);
  const passwordHasher = new ScryptPasswordHasher();
  const tokenService = new HmacTokenService({
    accessSecret: 'test_access_secret_key_123456',
    refreshSecret: 'test_refresh_secret_key_123456',
    accessTtlSeconds: 900,
    refreshTtlSeconds: 604800,
  });
  const publisher: IAuthEventPublisher = { publishOtpRequested };

  return {
    userRepository,
    otpRepository,
    passwordHasher,
    authService: new AuthService(
      userRepository,
      otpRepository,
      passwordHasher,
      tokenService,
      publisher,
    ),
    publishOtpRequested,
  };
}

describe('AuthService', () => {
  it('registers a new candidate, hashes the password, publishes an OTP event, and omits password from DTO', async () => {
    const { authService, userRepository, publishOtpRequested } = createTestAuthService();

    const result = await authService.register({
      fullName: '  Jane Doe ',
      email: 'JANE@Example.com ',
      password: 'Password1',
      role: 'candidate',
    });

    expect(result.user.name).toBe('Jane Doe');
    expect(result.user.email).toBe('jane@example.com');
    expect(result.user.status).toBe('UNVERIFIED');
    expect(result.user).not.toHaveProperty('password');
    expect(publishOtpRequested).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: result.user.id,
        email: result.user.email,
        name: result.user.name,
        otp: expect.stringMatching(/^\d{6}$/),
      }),
    );

    const persisted = await userRepository.findByEmail('jane@example.com');
    expect(persisted).not.toBeNull();
    expect(persisted?.password).not.toBe('Password1');
  });

  it('rejects duplicate email registration with 409 CONFLICT', async () => {
    const { authService } = createTestAuthService();

    await authService.register({
      fullName: 'Jane Doe',
      email: 'jane@example.com',
      password: 'Password1',
    });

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

  it('registers a recruiter with RECRUITER role, UNVERIFIED status, hashed password, and publishes OTP event', async () => {
    const { authService, userRepository, passwordHasher, publishOtpRequested } =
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
    expect(publishOtpRequested).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: result.user.id,
        email: result.user.email,
        name: result.user.name,
        otp: expect.stringMatching(/^\d{6}$/),
      }),
    );

    const persisted = await userRepository.findByEmail('hr@acmecorp.com');
    expect(persisted).not.toBeNull();
    expect(persisted?.password).not.toBe('Password@123');
    expect(await passwordHasher.verify('Password@123', persisted!.password)).toBe(true);
  });

  it('rejects duplicate recruiter email with 409 CONFLICT', async () => {
    const { authService } = createTestAuthService();

    await authService.registerRecruiter({
      companyName: 'Acme Corp',
      email: 'hr@acmecorp.com',
      password: 'Password@123',
    });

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
    const { userRepository, otpRepository, passwordHasher } = createTestAuthService();
    vi.spyOn(passwordHasher, 'hash').mockRejectedValueOnce(new Error('Hash failure'));
    const tokenService = new HmacTokenService({
      accessSecret: 'test_access_secret_key_123456',
      refreshSecret: 'test_refresh_secret_key_123456',
      accessTtlSeconds: 900,
      refreshTtlSeconds: 604800,
    });
    const service = new AuthService(userRepository, otpRepository, passwordHasher, tokenService);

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
