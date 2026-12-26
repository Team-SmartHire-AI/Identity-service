import { once } from 'node:events';
import { createHash } from 'node:crypto';
import { test, expect } from '@playwright/test';
import { createApp } from '../../src/app.js';
import { createContainer } from '../../src/container.js';
import { GoogleProvider } from '../../src/services/google.provider.js';
import { InMemoryUserRepository } from '../repositories/in-memory-user.repository.js';
import { InMemoryRefreshTokenRepository } from '../repositories/in-memory-refresh-token.repository.js';

test('Google sign-in uses the existing refresh rotation and logout flow', async ({ request }) => {
  const config = {
    clientId: 'test',
    clientSecret: 'server-secret',
    frontend: 'http://localhost:5173',
    redirectUri: 'http://localhost:3001/api/v1/auth/google/callback',
  };
  const userRepository = new InMemoryUserRepository();
  const refreshTokenRepository = new InMemoryRefreshTokenRepository(userRepository);
  const provider = new GoogleProvider(config);
  const email = 'candidate@example.com';
  let exchanges = 0;
  let query: URLSearchParams;
  const container = createContainer(
    {
      userRepository,
      refreshTokenRepository,
      googleUserRepository: {
        findBySubject: async () => userRepository.findByEmail(email),
        createCandidate: async (identity, password) =>
          userRepository.createUser({
            email: identity.email,
            name: 'Candidate',
            password,
            status: 'ACTIVE',
          }),
      },
      googleProvider: {
        authorizationUrl: provider.authorizationUrl.bind(provider),
        async exchange(code, verifier, nonce) {
          exchanges++;
          expect(code).toBe('test-code');
          expect(nonce).toBe(query.get('nonce'));
          expect(createHash('sha256').update(verifier).digest('base64url')).toBe(
            query.get('code_challenge'),
          );
          return { sub: 'test-subject', email };
        },
      },
    },
    config,
  );
  const server = createApp(container).listen(0, '127.0.0.1');
  try {
    await once(server, 'listening');
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Missing server');
    const base = 'http://127.0.0.1:' + address.port + '/api/v1/auth';
    const start = async () => {
      const response = await request.get(base + '/google?returnTo=https://example.org', {
        maxRedirects: 0,
      });
      const url = new URL(response.headers().location);
      expect(url.origin).toBe('https://accounts.google.com');
      expect(url.searchParams.get('code_challenge_method')).toBe('S256');
      expect(url.searchParams.has('client_secret')).toBe(false);
      expect(response.headers()['set-cookie']).toContain('HttpOnly');
      query = url.searchParams;
      return base + '/google/callback?code=test-code&state=' + query.get('state');
    };
    const bad = await request.get((await start()) + 'x', { maxRedirects: 0 });
    expect(bad.headers().location).toBe(config.frontend + '/login?error=google_failed');
    expect(exchanges).toBe(0);
    const callback = await start();
    const success = await request.get(callback, { maxRedirects: 0 });
    expect(success.headers().location).toBe(config.frontend + '/');
    expect(success.headers()['cache-control']).toBe('no-store');
    expect(success.headers()['set-cookie']).toContain('refreshToken=');
    const replay = await request.get(callback, { maxRedirects: 0 });
    expect(replay.headers().location).toContain('google_failed');
    expect(exchanges).toBe(1);
    const refresh = await request.post(base + '/refresh');
    const { data } = await refresh.json();
    expect(data.user).toMatchObject({ email, role: 'CANDIDATE', status: 'ACTIVE' });
    expect(data.accessToken).toBeTruthy();
    expect(data.user).not.toHaveProperty('password');
    expect((await request.post(base + '/logout', { data: {} })).ok()).toBe(true);
    expect((await request.post(base + '/refresh')).status()).toBe(401);
  } finally {
    server.close();
  }
});
