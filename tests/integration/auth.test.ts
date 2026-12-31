import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import {
  type APIRequestContext,
  expect,
  request as playwrightRequest,
  test,
} from '@playwright/test';
import { createApp } from '../../src/app.js';
import { env } from '../../src/config/env.js';
import {
  API_ROUTES,
  ERROR_CODES,
  HTTP_STATUS,
  RESPONSE_MESSAGES,
} from '../../src/constants/index.js';
import { createContainer } from '../../src/container.js';
import { InMemoryOtpRepository } from '../repositories/in-memory-otp.repository.js';
import { InMemoryPasswordResetTokenRepository } from '../repositories/in-memory-password-reset-token.repository.js';
import { InMemoryRefreshTokenRepository } from '../repositories/in-memory-refresh-token.repository.js';
import { InMemoryUserRepository } from '../repositories/in-memory-user.repository.js';

const REGISTER_PATH = `${API_ROUTES.API_V1_PREFIX}${API_ROUTES.AUTH_PREFIX}${API_ROUTES.AUTH_REGISTER}`;
const LOGIN_PATH = `${API_ROUTES.API_V1_PREFIX}${API_ROUTES.AUTH_PREFIX}${API_ROUTES.AUTH_LOGIN}`;
const REFRESH_PATH = `${API_ROUTES.API_V1_PREFIX}${API_ROUTES.AUTH_PREFIX}${API_ROUTES.AUTH_REFRESH}`;
const LOGOUT_PATH = `${API_ROUTES.API_V1_PREFIX}${API_ROUTES.AUTH_PREFIX}${API_ROUTES.AUTH_LOGOUT}`;
const VERIFY_OTP_PATH = `${API_ROUTES.API_V1_PREFIX}${API_ROUTES.AUTH_PREFIX}${API_ROUTES.AUTH_VERIFY_OTP}`;
const RESEND_OTP_PATH = `${API_ROUTES.API_V1_PREFIX}${API_ROUTES.AUTH_PREFIX}${API_ROUTES.AUTH_RESEND_OTP}`;
const FORGOT_PASSWORD_PATH = `${API_ROUTES.API_V1_PREFIX}${API_ROUTES.AUTH_PREFIX}${API_ROUTES.AUTH_FORGOT_PASSWORD}`;
const RESET_PASSWORD_PATH = `${API_ROUTES.API_V1_PREFIX}${API_ROUTES.AUTH_PREFIX}${API_ROUTES.AUTH_RESET_PASSWORD}`;

test.describe('Authentication API (/api/v1/auth)', () => {
  let server: Server;
  let apiContext: APIRequestContext;
  let userRepository: InMemoryUserRepository;
  let otpRepository: InMemoryOtpRepository;
  let passwordResetTokenRepository: InMemoryPasswordResetTokenRepository;
  let refreshTokenRepository: InMemoryRefreshTokenRepository;
  const publishedOtpEvents: Array<{ email: string; otp: string; purpose: string }> = [];

  test.beforeAll(async () => {
    userRepository = new InMemoryUserRepository();
    otpRepository = new InMemoryOtpRepository(userRepository);
    refreshTokenRepository = new InMemoryRefreshTokenRepository(userRepository);
    passwordResetTokenRepository = new InMemoryPasswordResetTokenRepository(
      userRepository,
      refreshTokenRepository,
    );
    const app = createApp(
      createContainer({
        userRepository,
        otpRepository,
        passwordResetTokenRepository,
        refreshTokenRepository,
        authEventPublisher: {
          publishUserRegistered: async () => {},
          publishOtpEmailRequested: async (payload) => {
            publishedOtpEvents.push({
              email: payload.email,
              otp: payload.otp,
              purpose: payload.purpose,
            });
          },
          publishPasswordResetRequested: async () => {},
        },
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

  test('verifies OTP, handles resend cooldown, and invalidates previous OTP via HTTP', async () => {
    const email = 'otp.flow@example.com';
    const registerRes = await apiContext.post(REGISTER_PATH, {
      data: {
        fullName: 'Otp Candidate',
        email,
        password: 'Password@1',
        role: 'candidate',
      },
    });
    const registerBody = (await registerRes.json()) as {
      data: { user: { id: string } };
    };
    expect(registerRes.status()).toBe(HTTP_STATUS.CREATED);

    const firstEvent = publishedOtpEvents.find((item) => item.email === email);
    expect(firstEvent?.otp).toMatch(/^\d{6}$/);

    const cooldownRes = await apiContext.post(RESEND_OTP_PATH, {
      data: { email },
    });
    const cooldownBody = (await cooldownRes.json()) as {
      success: boolean;
      message: string;
    };
    expect(cooldownRes.status()).toBe(HTTP_STATUS.OK);
    expect(cooldownBody.success).toBe(true);
    expect(cooldownBody.message).toBe(RESPONSE_MESSAGES.OTP_RESEND_SUCCESS);
    expect(publishedOtpEvents.filter((item) => item.email === email)).toHaveLength(1);

    const firstRecord = await otpRepository.findLatestByUserId(registerBody.data.user.id);
    await otpRepository.update(firstRecord!.id, {
      createdAt: new Date(Date.now() - (env.otpResendCooldownSeconds + 5) * 1000),
    });

    const resendRes = await apiContext.post(RESEND_OTP_PATH, {
      data: { email },
    });
    expect(resendRes.status()).toBe(HTTP_STATUS.OK);

    const latestEvent = [...publishedOtpEvents].reverse().find((item) => item.email === email);
    expect(latestEvent?.otp).toMatch(/^\d{6}$/);

    if (firstEvent && latestEvent && firstEvent.otp !== latestEvent.otp) {
      const staleOtpRes = await apiContext.post(VERIFY_OTP_PATH, {
        data: { email, otp: firstEvent.otp },
      });
      expect(staleOtpRes.status()).toBe(HTTP_STATUS.BAD_REQUEST);
    }

    const verifyRes = await apiContext.post(VERIFY_OTP_PATH, {
      data: { email, otp: latestEvent!.otp },
    });
    const verifyBody = (await verifyRes.json()) as {
      success: boolean;
      data: { user: { status: string } };
    };
    expect(verifyRes.status()).toBe(HTTP_STATUS.OK);
    expect(verifyBody.success).toBe(true);
    expect(verifyBody.data.user.status).toBe('ACTIVE');

    const unknownForgotRes = await apiContext.post(FORGOT_PASSWORD_PATH, {
      data: { email: 'missing@example.com' },
    });
    const unknownForgotBody = (await unknownForgotRes.json()) as {
      success: boolean;
      message: string;
    };
    expect(unknownForgotRes.status()).toBe(HTTP_STATUS.OK);
    expect(unknownForgotBody.success).toBe(true);
    expect(unknownForgotBody.message).toBe(RESPONSE_MESSAGES.FORGOT_PASSWORD_SUCCESS);
    expect(publishedOtpEvents.some((item) => item.email === 'missing@example.com')).toBe(false);

    const forgotRes = await apiContext.post(FORGOT_PASSWORD_PATH, {
      data: { email },
    });
    const forgotBody = (await forgotRes.json()) as {
      success: boolean;
      message: string;
    };
    expect(forgotRes.status()).toBe(HTTP_STATUS.OK);
    expect(forgotBody.message).toBe(RESPONSE_MESSAGES.FORGOT_PASSWORD_SUCCESS);

    const resetOtpEvent = [...publishedOtpEvents]
      .reverse()
      .find((item) => item.email === email && item.purpose === 'PASSWORD_RESET');
    expect(resetOtpEvent?.otp).toMatch(/^\d{6}$/);

    const verifyResetOtpRes = await apiContext.post(VERIFY_OTP_PATH, {
      data: { email, otp: resetOtpEvent!.otp, purpose: 'PASSWORD_RESET' },
    });
    const verifyResetOtpBody = (await verifyResetOtpRes.json()) as {
      success: boolean;
      data: { resetToken?: string };
    };
    expect(verifyResetOtpRes.status()).toBe(HTTP_STATUS.OK);
    expect(verifyResetOtpBody.data.resetToken).toBeTruthy();

    const resetRes = await apiContext.post(RESET_PASSWORD_PATH, {
      data: { token: verifyResetOtpBody.data.resetToken, newPassword: 'NewPassword@1' },
    });
    expect(resetRes.status()).toBe(HTTP_STATUS.OK);

    const loginNewRes = await apiContext.post(LOGIN_PATH, {
      data: { email, password: 'NewPassword@1' },
    });
    expect(loginNewRes.status()).toBe(HTTP_STATUS.OK);

    const setCookieHeader = loginNewRes.headers()['set-cookie'];
    const tokenMatch = setCookieHeader?.match(/refreshToken=([^;]+)/);
    expect(tokenMatch?.[1]).toBeTruthy();
    const initialCookie = `refreshToken=${tokenMatch![1]}`;

    // Refresh rotates token cleanly
    const refreshRes = await apiContext.post(REFRESH_PATH, {
      headers: { Cookie: initialCookie },
    });
    expect(refreshRes.status()).toBe(HTTP_STATUS.OK);
    const rotatedMatch = refreshRes.headers()['set-cookie']?.match(/refreshToken=([^;]+)/);
    expect(rotatedMatch?.[1]).toBeTruthy();
    const rotatedCookie = `refreshToken=${rotatedMatch![1]}`;

    // Logout revokes the active refresh token and clears the cookie
    const logoutRes = await apiContext.post(LOGOUT_PATH, {
      headers: { Cookie: rotatedCookie },
    });
    const logoutBody = (await logoutRes.json()) as { success: boolean; message: string };
    expect(logoutRes.status()).toBe(HTTP_STATUS.OK);
    expect(logoutBody.success).toBe(true);
    expect(logoutBody.message).toBe(RESPONSE_MESSAGES.LOGOUT_SUCCESS);
    expect(logoutRes.headers()['set-cookie']).toContain('refreshToken=;');

    // Reusing the revoked refresh token after logout is rejected with 401
    const replayAfterLogoutRes = await apiContext.post(REFRESH_PATH, {
      headers: { Cookie: rotatedCookie },
    });
    expect(replayAfterLogoutRes.status()).toBe(HTTP_STATUS.UNAUTHORIZED);
  });
});

test('auth/me returns the current role and checks token version and account status', async ({
  request,
}) => {
  const userRepository = new InMemoryUserRepository();
  const user = await userRepository.createUser({
    name: 'Recruiter',
    email: 'recruiter@example.test',
    password: 'unused-fixture',
    role: 'RECRUITER',
    status: 'ACTIVE',
  });
  const container = createContainer({ userRepository });
  const server = await new Promise<Server>((resolve, reject) => {
    const instance = createApp(container).listen(0, '127.0.0.1', () => resolve(instance));
    instance.once('error', reject);
  });
  try {
    const url = 'http://127.0.0.1:' + (server.address() as AddressInfo).port + '/api/v1/auth/me';
    const token = container.tokenService.signAccessToken(user.id, user.email, user.tokenVersion);
    const headers = { authorization: 'Bearer ' + token };
    expect((await request.get(url)).status()).toBe(401);
    expect(
      (await request.get(url, { headers: { authorization: 'Bearer invalid' } })).status(),
    ).toBe(401);

    const response = await request.get(url, { headers });
    expect(response.status()).toBe(200);
    expect(response.headers()['cache-control']).toBe('no-store');
    expect((await response.json()).data).toEqual({
      id: user.id,
      role: 'RECRUITER',
      status: 'ACTIVE',
    });

    await userRepository.update(user.id, { role: 'CANDIDATE' });
    expect((await (await request.get(url, { headers })).json()).data.role).toBe('CANDIDATE');
    await userRepository.update(user.id, { status: 'SUSPENDED' });
    expect((await request.get(url, { headers })).status()).toBe(403);
    await userRepository.update(user.id, { status: 'ACTIVE', tokenVersion: user.tokenVersion + 1 });
    expect((await request.get(url, { headers })).status()).toBe(401);
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve())),
    );
  }
});
