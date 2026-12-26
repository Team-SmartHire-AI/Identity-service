import { generateKeyPairSync } from 'node:crypto';
import { SignJWT } from 'jose';
import { describe, expect, it, vi } from 'vitest';
import { parseEnv } from '../../src/config/env.js';
import { GoogleProvider } from '../../src/services/google.provider.js';
import { GOOGLE_FLOW_MS, GoogleAuthService } from '../../src/services/google-auth.service.js';

const config = {
  clientId: 'client',
  clientSecret: 'secret',
  redirectUri: 'http://localhost:3001/api/v1/auth/google/callback',
  frontend: 'http://localhost:5173',
};
const keys = generateKeyPairSync('rsa', { modulusLength: 2048 });
const identity = { sub: 'google-1', email: 'candidate@example.com' };
const now = Math.floor(Date.now() / 1000);

async function providerWith(overrides: Record<string, unknown> = {}, invalidSignature = false) {
  const token = await new SignJWT({
    ...identity,
    email_verified: true,
    nonce: 'browser',
    iss: 'https://accounts.google.com',
    aud: config.clientId,
    iat: now,
    exp: now + 600,
    ...overrides,
  })
    .setProtectedHeader({ alg: 'RS256' })
    .sign(keys.privateKey);
  const request = vi.fn<typeof fetch>().mockResolvedValue(Response.json({ id_token: token }));
  const publicKey = invalidSignature
    ? generateKeyPairSync('rsa', { modulusLength: 2048 }).publicKey
    : keys.publicKey;
  return { provider: new GoogleProvider(config, async () => publicKey, request), request };
}

describe('Google OIDC', () => {
  it('verifies a signed ID token and binds the exchange to PKCE and the callback', async () => {
    const { provider, request } = await providerWith();
    expect(await provider.exchange('code', 'verifier', 'browser')).toMatchObject(identity);
    const body = request.mock.calls[0][1]?.body as URLSearchParams;
    expect(body.get('code_verifier')).toBe('verifier');
    expect(body.get('redirect_uri')).toBe(config.redirectUri);
  });
  it.each([
    { iss: 'other' },
    { aud: 'other' },
    { azp: 'other' },
    { nonce: 'other' },
    { exp: now - 100 },
    { email_verified: false },
    { sub: '' },
  ])('rejects invalid claims %j', async (claims) => {
    const { provider } = await providerWith(claims);
    await expect(provider.exchange('code', 'verifier', 'browser')).rejects.toThrow();
  });
  it('rejects a signature from a different key', async () => {
    const { provider } = await providerWith({}, true);
    await expect(provider.exchange('code', 'verifier', 'browser')).rejects.toThrow();
  });
  it('builds the registered callback from the public Identity origin', () => {
    const settings = parseEnv({
      DATABASE_URL: 'postgresql://localhost/test',
      RABBITMQ_URL: 'amqp://localhost',
      GOOGLE_CLIENT_ID: config.clientId,
      GOOGLE_CLIENT_SECRET: config.clientSecret,
      IDENTITY_ORIGIN: 'http://localhost:3001',
      FRONTEND_URL: config.frontend,
      CORS_ORIGIN: config.frontend,
    });
    expect(settings.google?.redirectUri).toBe(config.redirectUri);
    expect(settings.google?.frontend).toBe(config.frontend);
  });

  it('rejects partial credentials, insecure origins and wildcard CORS', () => {
    const base = {
      DATABASE_URL: 'postgresql://localhost/test',
      RABBITMQ_URL: 'amqp://localhost',
      GOOGLE_CLIENT_ID: 'client',
      GOOGLE_CLIENT_SECRET: 'secret',
    };
    for (const change of [
      { GOOGLE_CLIENT_SECRET: '' },
      { IDENTITY_ORIGIN: 'http://example.org' },
      { CORS_ORIGIN: '*' },
    ]) {
      expect(() => parseEnv({ ...base, ...change })).toThrow();
    }
  });
});

function fixture() {
  const provider = new GoogleProvider(config);
  const exchange = vi.spyOn(provider, 'exchange').mockResolvedValue(identity);
  const create = vi.fn();
  const findBySubject = vi.fn().mockResolvedValue(null);
  const createCandidate = vi.fn().mockResolvedValue(null);
  const service = new GoogleAuthService(
    provider,
    { findBySubject, createCandidate },
    { hash: vi.fn(), verify: vi.fn() },
    { create },
  );
  const { cookie, url } = service.begin();
  const state = new URL(url).searchParams.get('state')!;
  return { service, exchange, create, findBySubject, createCandidate, cookie, state };
}
it('rejects swapped and expired browser flows before contacting Google', async () => {
  const { service, cookie, state, exchange } = fixture();
  await expect(service.complete(service.begin().cookie, state, 'code')).rejects.toThrow();
  vi.useFakeTimers();
  try {
    vi.advanceTimersByTime(GOOGLE_FLOW_MS + 1);
    await expect(service.complete(cookie, state, 'code')).rejects.toThrow();
  } finally {
    vi.useRealTimers();
  }
  expect(exchange).not.toHaveBeenCalled();
});
it.each([null, { status: 'SUSPENDED' }, { role: 'ADMIN' }, { email: 'changed@example.com' }])(
  'rejects a collision or ineligible user %j',
  async (change) => {
    const { service, cookie, state, create, findBySubject } = fixture();
    findBySubject.mockResolvedValue(
      change && { status: 'ACTIVE', role: 'CANDIDATE', email: identity.email, ...change },
    );
    await expect(service.complete(cookie, state, 'code')).rejects.toThrow();
    expect(create).not.toHaveBeenCalled();
  },
);
