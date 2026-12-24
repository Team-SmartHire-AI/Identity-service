import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import {
  type APIRequestContext,
  expect,
  request as playwrightRequest,
  test,
} from '@playwright/test';
import { createApp } from '../../src/app.js';
import {
  API_ROUTES,
  ERROR_CODES,
  HTTP_STATUS,
  RESPONSE_MESSAGES,
} from '../../src/constants/index.js';
import { createContainer } from '../../src/container.js';
import { InMemoryOtpRepository } from '../../src/repositories/implementations/in-memory-otp.repository.js';
import { InMemoryUserRepository } from '../../src/repositories/implementations/in-memory-user.repository.js';

const REGISTER_PATH = `${API_ROUTES.API_V1_PREFIX}${API_ROUTES.AUTH_PREFIX}${API_ROUTES.AUTH_REGISTER}`;
const LOGIN_PATH = `${API_ROUTES.API_V1_PREFIX}${API_ROUTES.AUTH_PREFIX}${API_ROUTES.AUTH_LOGIN}`;

test.describe('Authentication API (/api/v1/auth)', () => {
  let server: Server;
  let apiContext: APIRequestContext;
  let userRepository: InMemoryUserRepository;

  test.beforeAll(async () => {
    userRepository = new InMemoryUserRepository();
    const app = createApp(
      createContainer({
        userRepository,
        otpRepository: new InMemoryOtpRepository(userRepository),
      }),
    );
    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => resolve());
    });
    const { port } = server.address() as AddressInfo;
    apiContext = await playwrightRequest.newContext({
      baseURL: `http://127.0.0.1:${port}`,
    });
  });

  test.afterAll(async () => {
    await apiContext.dispose();
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  });

  test('registers a candidate and allows subsequent login with HttpOnly refresh cookie', async () => {
    const registerRes = await apiContext.post(REGISTER_PATH, {
      data: {
        fullName: 'Jane Candidate',
        email: 'Jane.Candidate@Example.com',
        password: 'Password@1',
        role: 'candidate',
      },
    });
    const registerBody = (await registerRes.json()) as {
      success: boolean;
      message: string;
      data: { user: Record<string, unknown> };
    };

    expect(registerRes.status()).toBe(HTTP_STATUS.CREATED);
    expect(registerBody.success).toBe(true);
    expect(registerBody.message).toBe(RESPONSE_MESSAGES.REGISTER_SUCCESS);
    expect(registerBody.data.user).toMatchObject({
      name: 'Jane Candidate',
      email: 'jane.candidate@example.com',
      status: 'UNVERIFIED',
    });
    expect(registerBody.data.user).not.toHaveProperty('password');

    const duplicateRes = await apiContext.post(REGISTER_PATH, {
      data: {
        fullName: 'Jane Duplicate',
        email: 'jane.candidate@example.com',
        password: 'Password@1',
      },
    });
    const duplicateBody = (await duplicateRes.json()) as {
      success: boolean;
      error: { code: string };
    };

    expect(duplicateRes.status()).toBe(HTTP_STATUS.CONFLICT);
    expect(duplicateBody.success).toBe(false);
    expect(duplicateBody.error.code).toBe(ERROR_CODES.CONFLICT);

    const unverifiedLoginRes = await apiContext.post(LOGIN_PATH, {
      data: {
        email: 'jane.candidate@example.com',
        password: 'Password@1',
      },
    });
    expect(unverifiedLoginRes.status()).toBe(HTTP_STATUS.FORBIDDEN);

    await userRepository.markEmailVerified(registerBody.data.user['id'] as string);

    const loginRes = await apiContext.post(LOGIN_PATH, {
      data: {
        email: 'jane.candidate@example.com',
        password: 'Password@1',
      },
    });
    const loginBody = (await loginRes.json()) as {
      success: boolean;
      message: string;
      data: { user: Record<string, unknown>; accessToken: string };
    };

    expect(loginRes.status()).toBe(HTTP_STATUS.OK);
    expect(loginBody.success).toBe(true);
    expect(loginBody.message).toBe(RESPONSE_MESSAGES.LOGIN_SUCCESS);
    expect(loginBody.data.user['email']).toBe('jane.candidate@example.com');
    expect(typeof loginBody.data.accessToken).toBe('string');
    expect(loginBody.data.accessToken.split('.')).toHaveLength(3);
    expect(loginRes.headers()['set-cookie']).toContain('refreshToken=');
    expect(loginRes.headers()['set-cookie']).toContain('HttpOnly');

    const badLoginRes = await apiContext.post(LOGIN_PATH, {
      data: {
        email: 'jane.candidate@example.com',
        password: 'WrongPassword1',
      },
    });
    expect(badLoginRes.status()).toBe(HTTP_STATUS.UNAUTHORIZED);
  });

  test('returns 400 VALIDATION_ERROR for invalid registration payload', async () => {
    const res = await apiContext.post(REGISTER_PATH, {
      data: {
        fullName: 'A',
        email: 'not-an-email',
        password: 'weak',
      },
    });
    const body = (await res.json()) as {
      success: boolean;
      error: { code: string; details?: unknown[] };
    };

    expect(res.status()).toBe(HTTP_STATUS.BAD_REQUEST);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe(ERROR_CODES.VALIDATION_ERROR);
  });

  test('returns 400 VALIDATION_ERROR when login password exceeds max length', async () => {
    const res = await apiContext.post(LOGIN_PATH, {
      data: {
        email: 'jane.candidate@example.com',
        password: 'ThisPasswordIsDefinitelyLongerThan20Chars',
      },
    });
    const body = (await res.json()) as {
      success: boolean;
      error: { code: string };
    };

    expect(res.status()).toBe(HTTP_STATUS.BAD_REQUEST);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe(ERROR_CODES.VALIDATION_ERROR);
  });
});
