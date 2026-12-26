import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import {
  type APIRequestContext,
  expect,
  request as playwrightRequest,
  test,
} from '@playwright/test';
import type { Express } from 'express';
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
import { InMemoryUserRepository } from '../repositories/in-memory-user.repository.js';
import { hashOtp } from '../../src/utils/otp.util.js';

const RECRUITER_REGISTER_PATH = `${API_ROUTES.API_V1_PREFIX}${API_ROUTES.AUTH_PREFIX}${API_ROUTES.AUTH_RECRUITER_REGISTER}`;
const VERIFY_OTP_PATH = `${API_ROUTES.API_V1_PREFIX}${API_ROUTES.AUTH_PREFIX}${API_ROUTES.AUTH_VERIFY_OTP}`;
const RESEND_OTP_PATH = `${API_ROUTES.API_V1_PREFIX}${API_ROUTES.AUTH_PREFIX}${API_ROUTES.AUTH_RESEND_OTP}`;

async function withTestServer(
  app: Express,
  fn: (apiContext: APIRequestContext) => Promise<void>,
): Promise<void> {
  let activeServer: Server | undefined;
  let apiContext: APIRequestContext | undefined;

  try {
    const server = await new Promise<Server>((resolve) => {
      const instance = app.listen(0, '127.0.0.1', () => resolve(instance));
    });
    activeServer = server;
    const { port } = server.address() as AddressInfo;
    apiContext = await playwrightRequest.newContext({
      baseURL: `http://127.0.0.1:${port}`,
    });
    await fn(apiContext);
  } finally {
    if (apiContext) {
      await apiContext.dispose();
    }
    if (activeServer) {
      await new Promise<void>((resolve, reject) => {
        activeServer?.close((err) => (err ? reject(err) : resolve()));
      });
    }
  }
}

test.describe('Email OTP Verification API (/api/v1/auth)', () => {
  test('registers recruiter, verifies OTP via HTTP, and prevents OTP reuse', async () => {
    const userRepository = new InMemoryUserRepository();
    const otpRepository = new InMemoryOtpRepository(userRepository);
    const app = createApp(
      createContainer({
        userRepository,
        otpRepository,
      }),
    );

    await withTestServer(app, async (apiContext) => {
      const regRes = await apiContext.post(RECRUITER_REGISTER_PATH, {
        data: {
          companyName: 'Acme Corp',
          email: 'hr@acmecorp.com',
          password: 'Password@123',
        },
      });
      const regBody = (await regRes.json()) as {
        data: { user: { id: string } };
      };
      expect(regRes.status()).toBe(HTTP_STATUS.CREATED);

      const stored = await otpRepository.findLatestByUserId(regBody.data.user.id);
      expect(stored).not.toBeNull();

      await otpRepository.replaceUserOtpWithCooldown(
        {
          userId: regBody.data.user.id,
          otpHash: hashOtp('654321', env.otpHmacSecret),
          expiresAt: new Date(Date.now() + 300_000),
        },
        0,
      );

      const verifyRes = await apiContext.post(VERIFY_OTP_PATH, {
        data: {
          email: 'hr@acmecorp.com',
          otp: '654321',
        },
      });
      const verifyBody = (await verifyRes.json()) as {
        success: boolean;
        message: string;
        data: { user: Record<string, unknown> };
      };

      expect(verifyRes.status()).toBe(HTTP_STATUS.OK);
      expect(verifyBody.success).toBe(true);
      expect(verifyBody.message).toBe(RESPONSE_MESSAGES.OTP_VERIFIED_SUCCESS);
      expect(verifyBody.data.user['status']).toBe('ACTIVE');

      const reuseRes = await apiContext.post(VERIFY_OTP_PATH, {
        data: {
          email: 'hr@acmecorp.com',
          otp: '654321',
        },
      });
      expect(reuseRes.status()).toBe(HTTP_STATUS.BAD_REQUEST);
    });
  });

  test('returns 400 VALIDATION_ERROR for malformed OTP payload and generic 200 for unknown resend email', async () => {
    const userRepository = new InMemoryUserRepository();
    const app = createApp(
      createContainer({
        userRepository,
        otpRepository: new InMemoryOtpRepository(userRepository),
      }),
    );

    await withTestServer(app, async (apiContext) => {
      const badVerify = await apiContext.post(VERIFY_OTP_PATH, {
        data: {
          email: 'hr@acmecorp.com',
          otp: '12ab',
        },
      });
      const badBody = (await badVerify.json()) as {
        success: boolean;
        error: { code: string };
      };
      expect(badVerify.status()).toBe(HTTP_STATUS.BAD_REQUEST);
      expect(badBody.error.code).toBe(ERROR_CODES.VALIDATION_ERROR);

      const unknownResend = await apiContext.post(RESEND_OTP_PATH, {
        data: {
          email: 'nonexistent@acmecorp.com',
        },
      });
      const unknownResendBody = (await unknownResend.json()) as {
        success: boolean;
        message: string;
      };
      expect(unknownResend.status()).toBe(HTTP_STATUS.OK);
      expect(unknownResendBody.success).toBe(true);
      expect(unknownResendBody.message).toBe(RESPONSE_MESSAGES.OTP_RESEND_SUCCESS);
    });
  });
});
