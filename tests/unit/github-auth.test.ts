import assert from 'node:assert/strict';
import { afterEach, describe, it, vi } from 'vitest';
import { parseEnv } from '../../src/config/env.js';
import { AppError } from '../../src/errors/app.error.js';
import type { User } from '../../src/models/user.model.js';
import type { IGithubUserRepository } from '../../src/repositories/interfaces/github-user.repository.interface.js';
import { GITHUB_FLOW_MS, GithubAuthService } from '../../src/services/github-auth.service.js';
import { GithubProvider } from '../../src/services/github.provider.js';
import type {
  GithubIdentity,
  IGithubProvider,
} from '../../src/services/interfaces/github-auth.interface.js';
import type { IPasswordHasher } from '../../src/services/interfaces/password-hasher.interface.js';
import type { ILoginSessionService } from '../../src/services/login-session.service.js';
import { AuthMapper } from '../../src/mappers/auth.mapper.js';

const githubConfig = {
  clientId: 'github-client-id',
  clientSecret: 'github-client-secret',
  redirectUri: 'http://localhost:3000/api/v1/auth/github/callback',
  frontend: 'http://localhost:5173',
};

const baseEnv = {
  NODE_ENV: 'test',
  PORT: '3000',
  DATABASE_URL: 'postgresql://postgres:postgres@localhost:5432/identity_service',
  RABBITMQ_URL: 'amqp://localhost:5672',
  JWT_ACCESS_SECRET: 'test-access-secret-minimum-32-chars!!',
  JWT_REFRESH_SECRET: 'test-refresh-secret-minimum-32-chars!',
  OTP_HMAC_SECRET: 'test-otp-hmac-secret-minimum-32-chars',
  IDENTITY_ORIGIN: 'http://localhost:3000',
  FRONTEND_URL: 'http://localhost:5173',
  CORS_ORIGIN: 'http://localhost:5173',
};

function makeUser(overrides: Partial<User> = {}): User {
  const now = new Date();
  return {
    id: 'user-1',
    name: 'Octo Cat',
    email: 'octo@example.com',
    password: 'hashed-password',
    role: 'CANDIDATE',
    status: 'ACTIVE',
    tokenVersion: 0,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

class FakeGithubUserRepository implements IGithubUserRepository {
  public readonly users: User[] = [];
  public readonly githubIds = new Map<string, User>();

  public async findByGithubId(githubId: string): Promise<User | null> {
    return this.githubIds.get(githubId) ?? null;
  }

  public async createCandidate(
    identity: GithubIdentity,
    passwordHash: string,
  ): Promise<User | null> {
    if (
      this.users.some((u) => u.email === identity.email) ||
      this.githubIds.has(identity.githubId)
    ) {
      return null;
    }
    const created = makeUser({
      id: `user-${this.users.length + 1}`,
      name: identity.name?.trim() || 'SmartHire User',
      email: identity.email,
      password: passwordHash,
    });
    this.users.push(created);
    this.githubIds.set(identity.githubId, created);
    return created;
  }
}

const fakeHasher: IPasswordHasher = {
  hash: vi.fn(async (plain: string) => `scrypt:${plain.slice(0, 8)}`),
  verify: vi.fn(async () => true),
};

const fakeSessions: ILoginSessionService = {
  create: vi.fn(async (user: User) => ({
    response: {
      accessToken: `access-${user.id}`,
      user: AuthMapper.toUserDto(user),
    },
    refreshToken: `refresh-${user.id}`,
    refreshTokenMaxAgeMs: 60_000,
  })),
};

describe('GithubProvider', () => {
  it('builds the GitHub authorization URL with minimal scopes and state', () => {
    const provider = new GithubProvider(githubConfig);
    const url = new URL(provider.authorizationUrl('state-value-123'));

    assert.equal(url.origin, 'https://github.com');
    assert.equal(url.pathname, '/login/oauth/authorize');
    assert.equal(url.searchParams.get('client_id'), githubConfig.clientId);
    assert.equal(url.searchParams.get('redirect_uri'), githubConfig.redirectUri);
    assert.equal(url.searchParams.get('scope'), 'read:user user:email');
    assert.equal(url.searchParams.get('state'), 'state-value-123');
  });

  it('exchanges code and prefers primary verified email', async () => {
    const fetchMock = vi.fn(async (input: string | URL | Request) => {
      const url = String(input);
      if (url === 'https://github.com/login/oauth/access_token') {
        return new Response(JSON.stringify({ access_token: 'gho_secret_token' }), { status: 200 });
      }
      if (url === 'https://api.github.com/user') {
        return new Response(JSON.stringify({ id: 98765, login: 'octocat', name: 'Octo Cat' }), {
          status: 200,
        });
      }
      if (url === 'https://api.github.com/user/emails') {
        return new Response(
          JSON.stringify([
            { email: 'secondary@example.com', primary: false, verified: true },
            { email: 'Primary@Example.com', primary: true, verified: true },
          ]),
          { status: 200 },
        );
      }
      throw new Error(`Unexpected URL: ${url}`);
    }) as unknown as typeof fetch;

    const provider = new GithubProvider(githubConfig, fetchMock);
    const identity = await provider.exchange('auth-code-123');

    assert.deepEqual(identity, {
      githubId: '98765',
      email: 'primary@example.com',
      name: 'Octo Cat',
    });
  });

  it('falls back to another verified email and login name when primary is unverified and name is null', async () => {
    const fetchMock = vi.fn(async (input: string | URL | Request) => {
      const url = String(input);
      if (url === 'https://github.com/login/oauth/access_token') {
        return new Response(JSON.stringify({ access_token: 'gho_secret_token' }), { status: 200 });
      }
      if (url === 'https://api.github.com/user') {
        return new Response(JSON.stringify({ id: 42, login: 'octologin', name: null }), {
          status: 200,
        });
      }
      return new Response(
        JSON.stringify([
          { email: 'unverified@example.com', primary: true, verified: false },
          { email: 'verified@example.com', primary: false, verified: true },
        ]),
        { status: 200 },
      );
    }) as unknown as typeof fetch;

    const provider = new GithubProvider(githubConfig, fetchMock);
    const identity = await provider.exchange('auth-code-123');

    assert.deepEqual(identity, {
      githubId: '42',
      email: 'verified@example.com',
      name: 'octologin',
    });
  });

  it('falls back to primary or first email when no verified email exists, and rejects when email list is empty', async () => {
    const fetchMock = vi.fn(async (input: string | URL | Request) => {
      const url = String(input);
      if (url === 'https://github.com/login/oauth/access_token') {
        return new Response(JSON.stringify({ access_token: 'gho_secret_token' }), { status: 200 });
      }
      if (url === 'https://api.github.com/user') {
        return new Response(JSON.stringify({ id: 42, login: 'octo', name: 'Octo' }), {
          status: 200,
        });
      }
      return new Response(
        JSON.stringify([{ email: 'unverified@example.com', primary: true, verified: false }]),
        { status: 200 },
      );
    }) as unknown as typeof fetch;

    const provider = new GithubProvider(githubConfig, fetchMock);
    const identity = await provider.exchange('code');
    assert.deepEqual(identity, {
      githubId: '42',
      email: 'unverified@example.com',
      name: 'Octo',
    });

    const emptyEmailFetch = vi.fn(async (input: string | URL | Request) => {
      const url = String(input);
      if (url === 'https://github.com/login/oauth/access_token') {
        return new Response(JSON.stringify({ access_token: 'gho_secret_token' }), { status: 200 });
      }
      if (url === 'https://api.github.com/user') {
        return new Response(JSON.stringify({ id: 42, login: 'octo', name: 'Octo' }), {
          status: 200,
        });
      }
      return new Response(JSON.stringify([]), { status: 200 });
    }) as unknown as typeof fetch;

    const providerEmpty = new GithubProvider(githubConfig, emptyEmailFetch);
    await assert.rejects(() => providerEmpty.exchange('code'), /email is required/i);
  });

  it('rejects token exchange failures and malformed API responses', async () => {
    const failingTokenFetch = vi.fn(
      async () => new Response('bad', { status: 502 }),
    ) as unknown as typeof fetch;
    const provider = new GithubProvider(githubConfig, failingTokenFetch);
    await assert.rejects(() => provider.exchange('code'), /token exchange failed/i);

    const malformedUserFetch = vi.fn(async (input: string | URL | Request) => {
      const url = String(input);
      if (url === 'https://github.com/login/oauth/access_token') {
        return new Response(JSON.stringify({ access_token: 'gho_token' }), { status: 200 });
      }
      if (url === 'https://api.github.com/user') {
        return new Response(JSON.stringify({ login: 'missing-id' }), { status: 200 });
      }
      return new Response(JSON.stringify([]), { status: 200 });
    }) as unknown as typeof fetch;

    const provider2 = new GithubProvider(githubConfig, malformedUserFetch);
    await assert.rejects(() => provider2.exchange('code'));
  });
});

describe('parseEnv GitHub configuration', () => {
  it('requires GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET to be paired', () => {
    assert.throws(() => parseEnv({ ...baseEnv, GITHUB_CLIENT_ID: 'only-id' }));
    assert.throws(() => parseEnv({ ...baseEnv, GITHUB_CLIENT_SECRET: 'only-secret' }));
  });

  it('configures GitHub independently from Google and validates origins', () => {
    const parsed = parseEnv({
      ...baseEnv,
      GITHUB_CLIENT_ID: 'gh-id',
      GITHUB_CLIENT_SECRET: 'gh-secret',
    });
    assert.equal(parsed.google, undefined);
    assert.deepEqual(parsed.github, {
      clientId: 'gh-id',
      clientSecret: 'gh-secret',
      redirectUri: 'http://localhost:3000/api/v1/auth/github/callback',
      frontend: 'http://localhost:5173',
    });

    assert.throws(() =>
      parseEnv({
        ...baseEnv,
        CORS_ORIGIN: '*',
        GITHUB_CLIENT_ID: 'gh-id',
        GITHUB_CLIENT_SECRET: 'gh-secret',
      }),
    );
  });
});

describe('GithubAuthService', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.clearAllMocks();
  });

  it('creates a new candidate user and issues session tokens', async () => {
    const provider: IGithubProvider = {
      authorizationUrl: (state) => `https://github.com/login/oauth/authorize?state=${state}`,
      exchange: vi.fn(async () => ({
        githubId: '999',
        email: 'new@example.com',
        name: 'New Candidate',
      })),
    };
    const repo = new FakeGithubUserRepository();
    const service = new GithubAuthService(provider, repo, fakeHasher, fakeSessions);

    const { cookie, url } = service.begin();
    const state = new URL(url).searchParams.get('state')!;
    const result = await service.complete(cookie, state, 'code-123');

    assert.equal(result.response.user.email, 'new@example.com');
    assert.equal(result.response.user.role, 'CANDIDATE');
    assert.equal(repo.users.length, 1);
    assert.equal((await repo.findByGithubId('999'))?.id, result.response.user.id);
  });

  it('authenticates an existing GitHub-linked candidate without creating a duplicate', async () => {
    const provider: IGithubProvider = {
      authorizationUrl: (state) => `https://github.com/login/oauth/authorize?state=${state}`,
      exchange: vi.fn(async () => ({
        githubId: '12345',
        email: 'octo@example.com',
        name: 'Octo Cat',
      })),
    };
    const repo = new FakeGithubUserRepository();
    const existing = makeUser();
    repo.users.push(existing);
    repo.githubIds.set('12345', existing);
    const service = new GithubAuthService(provider, repo, fakeHasher, fakeSessions);

    const { cookie, url } = service.begin();
    const state = new URL(url).searchParams.get('state')!;
    const result = await service.complete(cookie, state, 'code-123');

    assert.equal(result.response.user.id, 'user-1');
    assert.equal(repo.users.length, 1);
  });

  it('rejects invalid, swapped, expired, and replayed state before calling provider.exchange', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-01T00:00:00.000Z'));

    const exchange = vi.fn(async () => ({
      githubId: '1',
      email: 'a@example.com',
      name: 'A',
    }));
    const provider: IGithubProvider = {
      authorizationUrl: (state) => `https://github.com/login/oauth/authorize?state=${state}`,
      exchange,
    };
    const repo = new FakeGithubUserRepository();
    const service = new GithubAuthService(provider, repo, fakeHasher, fakeSessions);

    const flow1 = service.begin();
    const flow2 = service.begin();
    const state1 = new URL(flow1.url).searchParams.get('state')!;
    const state2 = new URL(flow2.url).searchParams.get('state')!;

    await assert.rejects(() => service.complete('bad-cookie', state1, 'code'), AppError);
    await assert.rejects(() => service.complete(flow1.cookie, state2, 'code'), AppError);
    assert.equal(exchange.mock.calls.length, 0);

    // Single-use replay prevention
    await service.complete(flow1.cookie, state1, 'code');
    await assert.rejects(() => service.complete(flow1.cookie, state1, 'code'), AppError);
    assert.equal(exchange.mock.calls.length, 1);

    // Expiry check
    vi.advanceTimersByTime(GITHUB_FLOW_MS + 1);
    await assert.rejects(() => service.complete(flow2.cookie, state2, 'code'), AppError);
    assert.equal(exchange.mock.calls.length, 1);
  });

  it('rejects matching email belonging to an existing local or Google account', async () => {
    const provider: IGithubProvider = {
      authorizationUrl: (state) => `https://github.com/login/oauth/authorize?state=${state}`,
      exchange: vi.fn(async () => ({
        githubId: 'new-gh-id',
        email: 'existing@example.com',
        name: 'Existing User',
      })),
    };
    const repo = new FakeGithubUserRepository();
    repo.users.push(makeUser({ email: 'existing@example.com' }));
    const service = new GithubAuthService(provider, repo, fakeHasher, fakeSessions);

    const { cookie, url } = service.begin();
    const state = new URL(url).searchParams.get('state')!;

    await assert.rejects(() => service.complete(cookie, state, 'code'), AppError);
    assert.equal(repo.users.length, 1);
    assert.equal(await repo.findByGithubId('new-gh-id'), null);
  });

  it('rejects suspended, non-candidate, or email-mismatched accounts', async () => {
    const provider: IGithubProvider = {
      authorizationUrl: (state) => `https://github.com/login/oauth/authorize?state=${state}`,
      exchange: vi.fn(async () => ({
        githubId: '12345',
        email: 'octo@example.com',
        name: 'Octo Cat',
      })),
    };

    for (const badUser of [
      makeUser({ status: 'SUSPENDED' }),
      makeUser({ status: 'UNVERIFIED' }),
      makeUser({ role: 'RECRUITER' }),
      makeUser({ email: 'other@example.com' }),
    ]) {
      const repo = new FakeGithubUserRepository();
      repo.users.push(badUser);
      repo.githubIds.set('12345', badUser);
      const service = new GithubAuthService(provider, repo, fakeHasher, fakeSessions);
      const { cookie, url } = service.begin();
      const state = new URL(url).searchParams.get('state')!;
      await assert.rejects(() => service.complete(cookie, state, 'code'), AppError);
    }
  });
});
