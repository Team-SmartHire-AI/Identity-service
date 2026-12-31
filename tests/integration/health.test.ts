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
  HEALTH_STATUS_VALUES,
  HTTP_STATUS,
  RESPONSE_MESSAGES,
} from '../../src/constants/index.js';

test.describe('GET /health', () => {
  let server: Server;
  let apiContext: APIRequestContext;

  test.beforeAll(async () => {
    const app = createApp();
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

  test('returns 200 OK with valid liveness payload and no sensitive config', async () => {
    const response = await apiContext.get(API_ROUTES.HEALTH);
    const body = (await response.json()) as {
      success: boolean;
      message: string;
      data: Record<string, unknown>;
    };

    expect(response.status()).toBe(HTTP_STATUS.OK);
    expect(response.headers()['content-type']).toMatch(/application\/json/);
    expect(response.headers()['cache-control']).toContain('no-store');

    expect(body).toMatchObject({
      success: true,
      message: RESPONSE_MESSAGES.HEALTH_OK,
      data: {
        service: env.serviceName,
        status: HEALTH_STATUS_VALUES.UP,
      },
    });

    const { timestamp, uptime } = body.data as { timestamp: string; uptime: number };
    expect(typeof timestamp).toBe('string');
    expect(new Date(timestamp).toISOString()).toBe(timestamp);
    expect(typeof uptime).toBe('number');
    expect(uptime).toBeGreaterThanOrEqual(0);

    expect(body.data).not.toHaveProperty('port');
    expect(body.data).not.toHaveProperty('databaseUrl');
    expect(body.data).not.toHaveProperty('rabbitmqUrl');
  });

  test('returns 204 No Content for /favicon.ico requests', async () => {
    const response = await apiContext.get(API_ROUTES.FAVICON);

    expect(response.status()).toBe(HTTP_STATUS.NO_CONTENT);
    expect(await response.text()).toBe('');
  });
});
