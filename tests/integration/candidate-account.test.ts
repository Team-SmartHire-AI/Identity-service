import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { test, expect } from '@playwright/test';
import { createApp } from '../../src/app.js';
import { API_ROUTES } from '../../src/constants/index.js';
import { createContainer } from '../../src/container.js';
import { CANDIDATE_ME } from '../../src/routes/candidate/candidate.routes.js';
import { InMemoryUserRepository } from '../repositories/in-memory-user.repository.js';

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
    candidateAccountRepository: { findByUserId: (id) => accounts.findById(id) },
  });
  const server = createApp(container).listen(0, '127.0.0.1');
  try {
    await once(server, 'listening');
    const address = server.address();
    if (!address || typeof address === 'string') throw Error('Missing HTTP address');
    const url = 'http://127.0.0.1:' + address.port + API_ROUTES.API_V1_PREFIX + CANDIDATE_ME;
    expect((await request.get(url)).status()).toBe(401);
    const access = container.tokenService.signAccessToken(
      current.id,
      current.email,
      current.tokenVersion,
    );
    const headers = { authorization: 'Bearer ' + access };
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
