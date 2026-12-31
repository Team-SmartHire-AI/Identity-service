import assert from 'node:assert/strict';
import { afterEach, describe, it, vi } from 'vitest';
import { parseEnv } from '../../src/config/env.ts';
import { AppError } from '../../src/errors/app.error.ts';
import type { User } from '../../src/models/user.model.ts';
import type { IGithubUserRepository } from '../../src/repositories/interfaces/github-user.repository.interface.ts';
import type {
  CreateOAuthStateInput,
  IOAuthStateRepository,
} from '../../src/repositories/interfaces/oauth-state.repository.interface.ts';
import { GITHUB_FLOW_MS, GithubAuthService } from '../../src/services/github-auth.service.ts';
import { GithubProvider } from '../../src/services/github.provider.ts';
import type {
  GithubIdentity,
  IGithubProvider,
} from '../../src/services/interfaces/github-auth.interface.ts';
import type { IPasswordHasher } from '../../src/services/interfaces/password-hasher.interface.ts';
import type { ILoginSessionService } from '../../src/services/login-session.service.ts';
import { AuthMapper } from '../../src/mappers/auth.mapper.ts';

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
  refreshToken: vi.fn(),
  logout: vi.fn(),
};

class InMemoryOAuthStateRepository implements IOAuthStateRepository {
  private readonly records = new Map<string, { expiresAt: Date; consumedAt: Date | null }>();

  public async create(input: CreateOAuthStateInput): Promise<void> {
    this.records.set(`${input.provider}:${input.stateHash}`, {
      expiresAt: input.expiresAt,
      consumedAt: null,
    });
  }

  public async consumeIfValid(provider: string, stateHash: string, now: Date): Promise<boolean> {
    const key = `${provider}:${stateHash}`;
    const record = this.records.get(key);
    if (!record || record.consumedAt !== null || record.expiresAt.getTime() <= now.getTime()) {
      return false;
    }
    record.consumedAt = now;
    return true;
  }

  public async deleteExpired(now: Date): Promise<void> {
    for (const [key, record] of this.records.entries()) {
      if (record.expiresAt.getTime() <= now.getTime()) {
        this.records.delete(key);
      }
    }
  }
}

describe('GithubProvider', () => {
  it('builds the GitHub authorization URL with minimal scopes, state, and S256 PKCE challenge', () => {
    const provider = new GithubProvider(githubConfig);
    const url = new URL(provider.authorizationUrl('state-value-123', 'pkce-challenge-456'));

    assert.equal(url.origin, 'https://github.com');
    assert.equal(url.pathname, '/login/oauth/authorize');
    assert.equal(url.searchParams.get('client_id'), githubConfig.clientId);
    assert.equal(url.searchParams.get('redirect_uri'), githubConfig.redirectUri);
    assert.equal(url.searchParams.get('scope'), 'read:user user:email');
    assert.equal(url.searchParams.get('state'), 'state-value-123');
    assert.equal(url.searchParams.get('code_challenge'), 'pkce-challenge-456');
    assert.equal(url.searchParams.get('code_challenge_method'), 'S256');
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
    const identity = await provider.exchange('auth-code-123', 'pkce-verifier-789');

    assert.deepEqual(identity, {
      githubId: '98765',
      email: 'primary@example.com',
      name: 'Octo Cat',
    });

    const tokenCall = (fetchMock as unknown as ReturnType<typeof vi.fn>).mock.calls[0];
    const tokenBody = tokenCall?.[1]?.body as URLSearchParams;
    assert.equal(tokenBody.get('code_verifier'), 'pkce-verifier-789');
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
    const identity = await provider.exchange('auth-code-123', 'verifier');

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
    const identity = await provider.exchange('code', 'verifier');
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
    await assert.rejects(() => providerEmpty.exchange('code', 'verifier'), /email is required/i);
  });

  it('rejects token exchange failures and malformed API responses', async () => {
    const failingTokenFetch = vi.fn(
      async () => new Response('bad', { status: 502 }),
    ) as unknown as typeof fetch;
    const provider = new GithubProvider(githubConfig, failingTokenFetch);
    await assert.rejects(() => provider.exchange('code', 'verifier'), /token exchange failed/i);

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
    await assert.rejects(() => provider2.exchange('code', 'verifier'));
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

  it('creates a new candidate user with PKCE and issues session tokens', async () => {
    const exchange = vi.fn(async (_code: string, _verifier: string) => ({
      githubId: '999',
      email: 'new@example.com',
      name: 'New Candidate',
    }));
    const provider: IGithubProvider = {
      authorizationUrl: (state, challenge) =>
        `https://github.com/login/oauth/authorize?state=${state}&code_challenge=${challenge}&code_challenge_method=S256`,
      exchange,
    };
    const repo = new FakeGithubUserRepository();
    const stateRepo = new InMemoryOAuthStateRepository();
    const service = new GithubAuthService(provider, repo, fakeHasher, fakeSessions, stateRepo);

    const { cookie, url } = await service.begin();
    const parsedUrl = new URL(url);
    const state = parsedUrl.searchParams.get('state')!;
    assert.equal(parsedUrl.searchParams.get('code_challenge_method'), 'S256');
    assert.ok(parsedUrl.searchParams.get('code_challenge'));

    const result = await service.complete(cookie, state, 'code-123');

    assert.equal(result.response.user.email, 'new@example.com');
    assert.equal(result.response.user.role, 'CANDIDATE');
    assert.equal(repo.users.length, 1);
    assert.equal((await repo.findByGithubId('999'))?.id, result.response.user.id);
    assert.equal(exchange.mock.calls[0]?.[1], cookie.split('.')[1]);
  });

  it('authenticates a returning GitHub-linked candidate even if their GitHub email changed without overwriting SmartHire email', async () => {
    const provider: IGithubProvider = {
      authorizationUrl: (state, challenge) =>
        `https://github.com/login/oauth/authorize?state=${state}&code_challenge=${challenge}`,
      exchange: vi.fn(async () => ({
        githubId: '12345',
        email: 'changed-on-github@example.com',
        name: 'Octo Cat',
      })),
    };
    const repo = new FakeGithubUserRepository();
    const existing = makeUser({ email: 'original@example.com' });
    repo.users.push(existing);
    repo.githubIds.set('12345', existing);
    const stateRepo = new InMemoryOAuthStateRepository();
    const service = new GithubAuthService(provider, repo, fakeHasher, fakeSessions, stateRepo);

    const { cookie, url } = await service.begin();
    const state = new URL(url).searchParams.get('state')!;
    const result = await service.complete(cookie, state, 'code-123');

    assert.equal(result.response.user.id, 'user-1');
    assert.equal(result.response.user.email, 'original@example.com');
    assert.equal(repo.users.length, 1);
  });

  it('rejects invalid, swapped, expired, and replayed state across instances before calling provider.exchange', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-01T00:00:00.000Z'));

    const exchange = vi.fn(async () => ({
      githubId: '1',
      email: 'a@example.com',
      name: 'A',
    }));
    const provider: IGithubProvider = {
      authorizationUrl: (state, challenge) =>
        `https://github.com/login/oauth/authorize?state=${state}&code_challenge=${challenge}`,
      exchange,
    };
    const repo = new FakeGithubUserRepository();
    const sharedStateRepo = new InMemoryOAuthStateRepository();
    const serviceInstance1 = new GithubAuthService(
      provider,
      repo,
      fakeHasher,
      fakeSessions,
      sharedStateRepo,
    );
    const serviceInstance2 = new GithubAuthService(
      provider,
      repo,
      fakeHasher,
      fakeSessions,
      sharedStateRepo,
    );

    const flow1 = await serviceInstance1.begin();
    const flow2 = await serviceInstance1.begin();
    const state1 = new URL(flow1.url).searchParams.get('state')!;
    const state2 = new URL(flow2.url).searchParams.get('state')!;

    await assert.rejects(() => serviceInstance2.complete('bad-cookie', state1, 'code'), AppError);
    await assert.rejects(() => serviceInstance2.complete(flow1.cookie, state2, 'code'), AppError);
    assert.equal(exchange.mock.calls.length, 0);

    // Cross-instance single-use atomic consumption
    await serviceInstance2.complete(flow1.cookie, state1, 'code');
    await assert.rejects(() => serviceInstance1.complete(flow1.cookie, state1, 'code'), AppError);
    assert.equal(exchange.mock.calls.length, 1);

    // Expiry check
    vi.advanceTimersByTime(GITHUB_FLOW_MS + 1);
    await assert.rejects(() => serviceInstance2.complete(flow2.cookie, state2, 'code'), AppError);
    assert.equal(exchange.mock.calls.length, 1);
  });

  it('rejects matching email belonging to an existing local or Google account', async () => {
    const provider: IGithubProvider = {
      authorizationUrl: (state, challenge) =>
        `https://github.com/login/oauth/authorize?state=${state}&code_challenge=${challenge}`,
      exchange: vi.fn(async () => ({
        githubId: 'new-gh-id',
        email: 'existing@example.com',
        name: 'Existing User',
      })),
    };
    const repo = new FakeGithubUserRepository();
    repo.users.push(makeUser({ email: 'existing@example.com' }));
    const stateRepo = new InMemoryOAuthStateRepository();
    const service = new GithubAuthService(provider, repo, fakeHasher, fakeSessions, stateRepo);

    const { cookie, url } = await service.begin();
    const state = new URL(url).searchParams.get('state')!;

    await assert.rejects(() => service.complete(cookie, state, 'code'), AppError);
    assert.equal(repo.users.length, 1);
    assert.equal(await repo.findByGithubId('new-gh-id'), null);
  });

  it('rejects suspended or non-candidate accounts', async () => {
    const provider: IGithubProvider = {
      authorizationUrl: (state, challenge) =>
        `https://github.com/login/oauth/authorize?state=${state}&code_challenge=${challenge}`,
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
    ]) {
      const repo = new FakeGithubUserRepository();
      repo.users.push(badUser);
      repo.githubIds.set('12345', badUser);
      const stateRepo = new InMemoryOAuthStateRepository();
      const service = new GithubAuthService(provider, repo, fakeHasher, fakeSessions, stateRepo);
      const { cookie, url } = await service.begin();
      const state = new URL(url).searchParams.get('state')!;
      await assert.rejects(() => service.complete(cookie, state, 'code'), AppError);
    }
  });
});
