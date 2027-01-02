import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { test, expect } from '@playwright/test';
import { createApp } from '../../src/app';
import { API_ROUTES } from '../../src/constants/index';
import { createContainer } from '../../src/container';
import { env } from '../../src/config/env';
import { InMemoryUserRepository } from '../repositories/in-memory-user.repository';

test('candidate account comes from the verified session and excludes private fields', async ({
  request,
}) => {
  const accounts = new InMemoryUserRepository();
  const current = await accounts.createUser({
    email: randomUUID() + '@example.invalid',
    name: 'Candidate',
    password: randomUUID(),
    status: 'ACTIVE',
  });
  const container = createContainer({
    userRepository: accounts,
    candidateAccountRepository: { findByUserId: (id) => accounts.findById(id) },
  });
  const server = createApp(container).listen(0, '127.0.0.1');
  try {
    await once(server, 'listening');
    const address = server.address();
    if (!address || typeof address === 'string') throw Error('Missing HTTP address');
    const url =
      'http://127.0.0.1:' +
      address.port +
      API_ROUTES.API_V1_PREFIX +
      API_ROUTES.CANDIDATE_PREFIX +
      API_ROUTES.CANDIDATE_ME;
    expect((await request.get(url)).status()).toBe(401);
    const access = container.tokenService.signAccessToken(
      current.id,
      current.email,
      current.tokenVersion,
    );
    const headers = { authorization: 'Bearer ' + access };
    const trusted = await request.get(url, { headers: { ...headers, origin: env.corsOrigins[0] } });
    expect(trusted.status()).toBe(200);
    const untrusted = await request.get(url, {
      headers: { ...headers, origin: 'https://untrusted.invalid' },
    });
    expect(untrusted.status()).toBe(403);
    expect((await untrusted.json()).message).toBe('Untrusted request origin');
    const crossSite = await request.get(url, {
      headers: { ...headers, 'sec-fetch-site': 'cross-site' },
    });
    expect(crossSite.status()).toBe(403);
    // Dashboard Service makes authenticated requests without browser origin headers.
    const result = await request.get(url, { headers, params: { userId: randomUUID() } });
    expect(result.status()).toBe(200);
    expect(result.headers()['cache-control']).toContain('no-store');
    expect((await result.json()).data).toEqual({
      user: { id: current.id, name: current.name, status: current.status, role: current.role },
    });
    await accounts.update(current.id, { status: 'SUSPENDED' });
    expect((await request.get(url, { headers })).status()).toBe(403);
  } finally {
    server.close();
  }
});
