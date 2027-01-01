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
import {
  API_ROUTES,
  ERROR_CODES,
  HTTP_STATUS,
  RESPONSE_MESSAGES,
} from '../../src/constants/index.js';
import { createContainer } from '../../src/container.js';
import { AppError } from '../../src/errors/app.error.js';
import { InMemoryOtpRepository } from '../repositories/in-memory-otp.repository.js';
import { InMemoryUserRepository } from '../repositories/in-memory-user.repository.js';
import type { IUserRepository } from '../../src/repositories/interfaces/user.repository.interface.js';

const RECRUITER_REGISTER_PATH = `${API_ROUTES.API_V1_PREFIX}${API_ROUTES.AUTH_PREFIX}${API_ROUTES.AUTH_RECRUITER_REGISTER}`;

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

test.describe('POST /api/v1/auth/recruiter/register', () => {
  test('creates a recruiter with RECRUITER role, UNVERIFIED status, no password, and no auth cookies', async () => {
    const app = createApp(
      createContainer({
        userRepository: new InMemoryUserRepository(),
        otpRepository: new InMemoryOtpRepository(),
      }),
    );

    await withTestServer(app, async (apiContext) => {
      const res = await apiContext.post(RECRUITER_REGISTER_PATH, {
        data: {
          companyName: '  Acme Hiring Inc.  ',
          email: 'HR@AcmeCorp.com',
          password: 'Password@123',
          role: 'ADMIN',
          status: 'ACTIVE',
        },
      });
      const body = (await res.json()) as {
        success: boolean;
        message: string;
        data: { user: Record<string, unknown> };
      };

      expect(res.status()).toBe(HTTP_STATUS.CREATED);
      expect(body.success).toBe(true);
      expect(body.message).toBe(RESPONSE_MESSAGES.REGISTER_SUCCESS);
      expect(body.data.user).toMatchObject({
        name: 'Acme Hiring Inc.',
        email: 'hr@acmecorp.com',
        role: 'RECRUITER',
        status: 'UNVERIFIED',
      });
      expect(body.data.user).not.toHaveProperty('password');
      expect(res.headers()['set-cookie']).toBeUndefined();
    });
  });

  test('returns 400 VALIDATION_ERROR for personal email, invalid password, or missing fields', async () => {
    const app = createApp(
      createContainer({
        userRepository: new InMemoryUserRepository(),
        otpRepository: new InMemoryOtpRepository(),
      }),
    );

    await withTestServer(app, async (apiContext) => {
      const res = await apiContext.post(RECRUITER_REGISTER_PATH, {
        data: {
          companyName: '',
          email: 'recruiter@gmail.com',
          password: 'short',
        },
      });
      const body = (await res.json()) as {
        success: boolean;
        error: { code: string; details: unknown[] };
      };

      expect(res.status()).toBe(HTTP_STATUS.BAD_REQUEST);
      expect(body.success).toBe(false);
      expect(body.error.code).toBe(ERROR_CODES.VALIDATION_ERROR);
      expect(Array.isArray(body.error.details)).toBe(true);
    });
  });

  test('returns 409 CONFLICT when email is already registered or DB throws unique constraint violation', async () => {
    const repo = new InMemoryUserRepository();
    const app = createApp(
      createContainer({
        userRepository: repo,
        otpRepository: new InMemoryOtpRepository(),
      }),
    );

    await withTestServer(app, async (apiContext) => {
      const first = await apiContext.post(RECRUITER_REGISTER_PATH, {
        data: {
          companyName: 'Acme Corp',
          email: 'hr@acmecorp.com',
          password: 'Password@123',
        },
      });
      expect(first.status()).toBe(HTTP_STATUS.CREATED);
      const firstBody = (await first.json()) as {
        data: { user: { id: string } };
      };

      const unverifiedRetry = await apiContext.post(RECRUITER_REGISTER_PATH, {
        data: {
          companyName: 'Acme Corp',
          email: 'HR@AcmeCorp.com',
          password: 'Password@123',
        },
      });
      expect(unverifiedRetry.status()).toBe(HTTP_STATUS.CREATED);

      await repo.markEmailVerified(firstBody.data.user.id);

      const duplicate = await apiContext.post(RECRUITER_REGISTER_PATH, {
        data: {
          companyName: 'Acme Two',
          email: 'HR@AcmeCorp.com',
          password: 'Password@123',
        },
      });
      const body = (await duplicate.json()) as {
        success: boolean;
        error: { code: string };
      };
      expect(duplicate.status()).toBe(HTTP_STATUS.CONFLICT);
      expect(body.error.code).toBe(ERROR_CODES.CONFLICT);
    });

    const raceRepo: IUserRepository = {
      findAll: async () => [],
      findById: async () => null,
      findByEmail: async () => null,
      create: async () => {
        throw AppError.conflict(RESPONSE_MESSAGES.EMAIL_ALREADY_EXISTS);
      },
      createUser: async () => {
        throw AppError.conflict(RESPONSE_MESSAGES.EMAIL_ALREADY_EXISTS);
      },
      update: async () => null,
      updateUnverifiedRegistration: async () => null,
      markEmailVerified: async () => null,
      updatePassword: async () => null,
      delete: async () => false,
    };

    await withTestServer(createApp(createContainer({ userRepository: raceRepo })), async (ctx) => {
      const res = await ctx.post(RECRUITER_REGISTER_PATH, {
        data: {
          companyName: 'Acme Race',
          email: 'race@acmecorp.com',
          password: 'Password@123',
        },
      });
      expect(res.status()).toBe(HTTP_STATUS.CONFLICT);
    });
  });

  test('returns 500 without leaking internal details on unexpected database errors', async () => {
    const failingRepo: IUserRepository = {
      findAll: async () => [],
      findById: async () => null,
      findByEmail: async () => null,
      create: async () => {
        throw new Error('Postgres secret connection error');
      },
      createUser: async () => {
        throw new Error('Postgres secret connection error');
      },
      update: async () => null,
      updateUnverifiedRegistration: async () => null,
      markEmailVerified: async () => null,
      updatePassword: async () => null,
      delete: async () => false,
    };

    await withTestServer(
      createApp(createContainer({ userRepository: failingRepo })),
      async (ctx) => {
        const res = await ctx.post(RECRUITER_REGISTER_PATH, {
          data: {
            companyName: 'Acme Corp',
            email: 'hr@acmecorp.com',
            password: 'Password@123',
          },
        });
        const body = await res.json();
        expect(res.status()).toBe(HTTP_STATUS.INTERNAL_SERVER_ERROR);
        expect(JSON.stringify(body)).not.toContain('Postgres secret connection error');
      },
    );
  });
});
