import { describe, expect, it, vi } from 'vitest';
import { HTTP_STATUS } from '../../src/constants/index.js';
import { AppError } from '../../src/errors/app.error.js';
import { InMemoryUserRepository } from '../../src/repositories/implementations/in-memory-user.repository.js';
import { AuthService } from '../../src/services/auth.service.js';
import type { IAuthEventPublisher } from '../../src/services/interfaces/auth-event-publisher.interface.js';
import { ScryptPasswordHasher } from '../../src/services/password-hasher.service.js';
import { HmacTokenService } from '../../src/services/token.service.js';

function createTestAuthService(publishUserRegistered = vi.fn().mockResolvedValue(undefined)) {
  const userRepository = new InMemoryUserRepository();
  const passwordHasher = new ScryptPasswordHasher();
  const tokenService = new HmacTokenService({
    accessSecret: 'test_access_secret_key_123456',
    refreshSecret: 'test_refresh_secret_key_123456',
    accessTtlSeconds: 900,
    refreshTtlSeconds: 604800,
  });
  const publisher: IAuthEventPublisher = { publishUserRegistered };

  return {
    userRepository,
    passwordHasher,
    authService: new AuthService(userRepository, passwordHasher, tokenService, publisher),
    publishUserRegistered,
  };
}

describe('AuthService', () => {
  it('registers a new candidate, hashes the password, publishes an event, and omits password from DTO', async () => {
    const { authService, userRepository, publishUserRegistered } = createTestAuthService();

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
    expect(publishUserRegistered).toHaveBeenCalledWith(result.user);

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

  it('logs in a registered user and issues access and refresh tokens', async () => {
    const { authService } = createTestAuthService();

    await authService.register({
      fullName: 'Jane Doe',
      email: 'jane@example.com',
      password: 'Password1',
    });

    const loginResult = await authService.login({
      email: 'JANE@example.com',
      password: 'Password1',
    });

    expect(loginResult.response.user.email).toBe('jane@example.com');
    expect(loginResult.response.accessToken.split('.')).toHaveLength(3);
    expect(loginResult.refreshToken.split('.')).toHaveLength(3);
    expect(loginResult.refreshTokenMaxAgeMs).toBe(604800 * 1000);
  });

  it('rejects invalid credentials with 401 UNAUTHORIZED', async () => {
    const { authService } = createTestAuthService();

    await authService.register({
      fullName: 'Jane Doe',
      email: 'jane@example.com',
      password: 'Password1',
    });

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
});
