import { ADMIN_LOGIN_LIMITS } from '../../src/routes/admin.routes.js';
import { provisionAdmin } from '../admin-account.js';
import { API_ROUTES as routes } from '../../src/constants/index.js';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { createApp } from '../../src/app.js';
import { createContainer } from '../../src/container.js';
import { InMemoryUserRepository } from '../repositories/in-memory-user.repository.js';
import { InMemoryRefreshTokenRepository } from '../repositories/in-memory-refresh-token.repository.js';
import { InMemoryOtpRepository } from '../repositories/in-memory-otp.repository.js';

test('admin workspace requires an active, provisioned admin and a current session', async ({
  request,
}) => {
  const users = new InMemoryUserRepository();
  const otps = new InMemoryOtpRepository(users);
  const container = createContainer({
    userRepository: users,
    refreshTokenRepository: new InMemoryRefreshTokenRepository(users),
    otpRepository: otps,
  });
  const admin = await provisionAdmin(container);
  const { email, password } = admin;
  const hash = await container.passwordHasher.hash(password);
  const server = createApp(container).listen(0, '127.0.0.1');
  try {
    await once(server, 'listening');
    const address = server.address();
    if (!address || typeof address === 'string') throw Error('Missing server address');
    const api = 'http://127.0.0.1:' + address.port + routes.API_V1_PREFIX;
    const auth = (path: string, data: object = {}) =>
      request.post(api + routes.AUTH_PREFIX + path, { data });
    const adminLogin = (data: object) =>
      request.post(api + routes.ADMIN_PREFIX + routes.AUTH_LOGIN, { data });
    const me = (token?: string) =>
      request.get(api + routes.ADMIN_PREFIX + routes.ADMIN_ME, {
        headers: token ? { Authorization: 'Bearer ' + token } : {},
      });
    const crossOrigin = await request.post(api + routes.ADMIN_PREFIX + routes.AUTH_LOGIN, {
      data: { email, password },
      headers: { Origin: 'https://untrusted.example' },
    });
    expect(crossOrigin.status()).toBe(403);
    expect(crossOrigin.headers()['set-cookie']).toBeUndefined();
    expect((await adminLogin({ email })).status()).toBe(400);
    expect((await me()).status()).toBe(401);
    expect((await me('invalid')).status()).toBe(401);
    expect(
      (
        await auth(routes.AUTH_REGISTER, {
          email: randomUUID() + '@example.invalid',
          fullName: 'New User',
          password,
          role: 'ADMIN',
        })
      ).status(),
    ).toBe(400);
    expect((await adminLogin({ email, password: 'incorrect!12' })).status()).toBe(401);
    expect((await auth(routes.AUTH_LOGIN, { email, password })).status()).toBe(401);
    await auth(routes.AUTH_FORGOT_PASSWORD, { email });
    expect(await otps.findLatestByUserId(admin.id, 'PASSWORD_RESET')).not.toBeNull();
    for (const role of ['CANDIDATE', 'RECRUITER'] as const) {
      const credentials = { email: randomUUID() + '@example.invalid', password };
      const regularUser = await users.createUser({
        ...credentials,
        name: role,
        password: hash,
        role,
        status: 'ACTIVE',
      });
      expect((await adminLogin(credentials)).status()).toBe(401);
      const regular = await auth(routes.AUTH_LOGIN, credentials);
      expect(regular.status()).toBe(200);
      const token = (await regular.json()).data.accessToken;
      expect((await me(token)).status()).toBe(403);
      await users.update(regularUser.id, { role: 'ADMIN' });
      expect((await me(token)).status()).toBe(401);
      expect((await auth(routes.AUTH_REFRESH)).status()).toBe(401);
    }
    for (const status of ['INVITED', 'UNVERIFIED', 'SUSPENDED'] as const) {
      await users.update(admin.id, { status });
      expect((await adminLogin({ email, password })).status()).toBe(401);
    }
    await users.update(admin.id, { status: 'ACTIVE' });
    const login = await adminLogin({ email, password });
    expect(login.status()).toBe(200);
    expect(login.headers()['set-cookie']).toContain('HttpOnly');
    const { accessToken } = (await login.json()).data;
    const response = await me(accessToken);
    expect(response.status()).toBe(200);
    const { user } = (await response.json()).data;
    expect(user).toMatchObject({ role: 'ADMIN', id: admin.id });
    expect(user).not.toHaveProperty('password');
    expect(response.headers()['cache-control']).toContain('no-store');
    const blocked = await request.post(api + routes.AUTH_PREFIX + routes.AUTH_REFRESH, {
      headers: { Origin: 'https://untrusted.example' },
    });
    expect(blocked.status()).toBe(403);
    const rotated = await auth(routes.AUTH_REFRESH);
    const next = (await rotated.json()).data.accessToken;
    expect((await me(accessToken)).status()).toBe(401);
    expect((await me(next)).status()).toBe(200);
    await users.update(admin.id, { status: 'SUSPENDED' });
    expect((await me(next)).status()).toBe(403);
    await users.update(admin.id, { status: 'ACTIVE', role: 'RECRUITER' });
    expect((await me(next)).status()).toBe(403);
    await users.update(admin.id, { role: 'ADMIN' });
    expect((await auth(routes.AUTH_LOGOUT)).status()).toBe(200);
    expect((await me(next)).status()).toBe(401);
  } finally {
    server.close();
  }
});

test('admin login limits normalized accounts and IPs before expensive password checks', async ({
  request,
}) => {
  const users = new InMemoryUserRepository();
  const container = createContainer({ userRepository: users });
  const server = createApp(container).listen(0, '127.0.0.1');
  try {
    await once(server, 'listening');
    const address = server.address();
    if (!address || typeof address === 'string') throw Error('Missing server address');
    const url =
      'http://127.0.0.1:' +
      address.port +
      routes.API_V1_PREFIX +
      routes.ADMIN_PREFIX +
      routes.AUTH_LOGIN;
    const email = randomUUID() + '@example.invalid';
    const login = (value?: string) =>
      request.post(url, { data: { email: value, password: 'incorrect!12' } });
    for (let i = 0; i < ADMIN_LOGIN_LIMITS.account; i++) {
      expect((await login(email)).status()).toBe(401);
    }
    const blocked = await login(email.toUpperCase());
    expect(blocked.status()).toBe(429);
    expect(blocked.headers()['retry-after']).toBeTruthy();
    for (let i = ADMIN_LOGIN_LIMITS.account + 1; i < ADMIN_LOGIN_LIMITS.ip; i++) {
      expect((await login()).status()).toBe(400);
    }
    expect((await login()).status()).toBe(429);
  } finally {
    server.close();
  }
});
