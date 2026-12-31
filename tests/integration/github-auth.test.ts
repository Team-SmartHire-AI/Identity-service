import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { expect, test } from '@playwright/test';
import { createApp } from '../../src/app.ts';
import { createContainer } from '../../src/container.ts';
import type { User } from '../../src/models/user.model.ts';
import type { IGithubUserRepository } from '../../src/repositories/interfaces/github-user.repository.interface.ts';
import type {
  CreateOAuthStateInput,
  IOAuthStateRepository,
} from '../../src/repositories/interfaces/oauth-state.repository.interface.ts';
import type {
  GithubIdentity,
  IGithubProvider,
} from '../../src/services/interfaces/github-auth.interface.ts';
import { InMemoryRefreshTokenRepository } from '../repositories/in-memory-refresh-token.repository.ts';
import { InMemoryUserRepository } from '../repositories/in-memory-user.repository.ts';

const githubConfig = {
  clientId: 'github-client-id',
  clientSecret: 'github-client-secret',
  redirectUri: 'http://localhost:3000/api/v1/auth/github/callback',
  frontend: 'http://localhost:5173',
};

class InMemoryGithubUserRepository implements IGithubUserRepository {
  private readonly githubIds = new Map<string, User>();

  constructor(private readonly store: InMemoryUserRepository) {}

  public async findByGithubId(githubId: string): Promise<User | null> {
    return this.githubIds.get(githubId) ?? null;
  }

  public async createCandidate(
    identity: GithubIdentity,
    passwordHash: string,
  ): Promise<User | null> {
    const existing = await this.store.findByEmail(identity.email);
    if (existing) return null;

    if (this.githubIds.has(identity.githubId)) return null;

    const now = new Date();
    const created = await this.store.create({
      id: randomUUID(),
      name: identity.name?.trim() || 'SmartHire User',
      email: identity.email,
      password: passwordHash,
      role: 'CANDIDATE',
      status: 'ACTIVE',
      tokenVersion: 0,
      createdAt: now,
      updatedAt: now,
    });
    this.githubIds.set(identity.githubId, created);
    return created;
  }
}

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

async function startTestApp(
  provider?: IGithubProvider,
  configure: boolean = true,
): Promise<{
  baseUrl: string;
  userRepo: InMemoryUserRepository;
  githubUserRepo: InMemoryGithubUserRepository;
  close: () => Promise<void>;
}> {
  const userRepo = new InMemoryUserRepository();
  const refreshTokenRepo = new InMemoryRefreshTokenRepository(userRepo);
  const githubUserRepo = new InMemoryGithubUserRepository(userRepo);
  const oauthStateRepo = new InMemoryOAuthStateRepository();

  const container = createContainer(
    {
      userRepository: userRepo,
      refreshTokenRepository: refreshTokenRepo,
      githubUserRepository: githubUserRepo,
      oauthStateRepository: oauthStateRepo,
      githubProvider: provider,
    },
    undefined,
    configure ? githubConfig : null,
  );

  const app = createApp(container);
  const server = createServer(app);

  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve());
  });

  const { port } = server.address() as AddressInfo;
  return {
    baseUrl: `http://127.0.0.1:${port}`,
    userRepo,
    githubUserRepo,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

function cookiePair(setCookieHeader: string | undefined, name: string): string | null {
  if (!setCookieHeader) return null;
  const match = new RegExp(`(${name}=[^;]+)`).exec(setCookieHeader);
  return match ? match[1] : null;
}

test('returns 503 when GitHub OAuth is not configured', async ({ request }) => {
  const { baseUrl, close } = await startTestApp(undefined, false);
  try {
    const startRes = await request.get(`${baseUrl}/api/v1/auth/github`, { maxRedirects: 0 });
    expect(startRes.status()).toBe(503);

    const callbackRes = await request.get(`${baseUrl}/api/v1/auth/github/callback`, {
      maxRedirects: 0,
    });
    expect(callbackRes.status()).toBe(503);
  } finally {
    await close();
  }
});

test('initiates GitHub OAuth with flow cookie and security headers, and rejects invalid/denied callbacks', async ({
  request,
}) => {
  let exchanges = 0;
  const provider: IGithubProvider = {
    authorizationUrl: (state) => `https://github.com/login/oauth/authorize?state=${state}`,
    exchange: async () => {
      exchanges += 1;
      return { githubId: '1', email: 'a@example.com', name: 'A' };
    },
  };

  const { baseUrl, close } = await startTestApp(provider, true);
  try {
    const startRes = await request.get(`${baseUrl}/api/v1/auth/github`, { maxRedirects: 0 });
    expect(startRes.status()).toBe(302);
    expect(startRes.headers()['cache-control']).toBe('no-store');
    expect(startRes.headers()['referrer-policy']).toBe('no-referrer');
    expect(startRes.headers().location).toContain(
      'https://github.com/login/oauth/authorize?state=',
    );

    const setCookie = startRes.headers()['set-cookie'];
    expect(setCookie).toContain('smarthire_github=');
    expect(setCookie).toContain('HttpOnly');
    const flowCookie = cookiePair(setCookie, 'smarthire_github');
    expect(flowCookie).not.toBeNull();

    // Authorization denial
    const deniedRes = await request.get(
      `${baseUrl}/api/v1/auth/github/callback?error=access_denied`,
      {
        headers: { cookie: flowCookie! },
        maxRedirects: 0,
      },
    );
    expect(deniedRes.status()).toBe(302);
    expect(deniedRes.headers().location).toBe(`${githubConfig.frontend}/login?error=github_failed`);

    // Invalid state
    const badStateRes = await request.get(
      `${baseUrl}/api/v1/auth/github/callback?state=${'a'.repeat(43)}&code=abc`,
      {
        headers: { cookie: flowCookie! },
        maxRedirects: 0,
      },
    );
    expect(badStateRes.status()).toBe(302);
    expect(badStateRes.headers().location).toBe(
      `${githubConfig.frontend}/login?error=github_failed`,
    );
    expect(exchanges).toBe(0);
  } finally {
    await close();
  }
});

test('authenticates new GitHub user, sets refreshToken cookie, prevents replay, and supports refresh/logout', async ({
  request,
}) => {
  let exchanges = 0;
  let receivedVerifier = '';
  const provider: IGithubProvider = {
    authorizationUrl: (state, challenge) =>
      `https://github.com/login/oauth/authorize?state=${state}&code_challenge=${challenge}&code_challenge_method=S256`,
    exchange: async (_code, verifier) => {
      exchanges += 1;
      receivedVerifier = verifier;
      return { githubId: '777', email: 'ghuser@example.com', name: 'GH User' };
    },
  };

  const { baseUrl, close } = await startTestApp(provider, true);
  try {
    const startRes = await request.get(`${baseUrl}/api/v1/auth/github`, { maxRedirects: 0 });
    const location = new URL(startRes.headers().location);
    const state = location.searchParams.get('state')!;
    expect(location.searchParams.get('code_challenge_method')).toBe('S256');
    expect(location.searchParams.get('code_challenge')).toBeTruthy();
    const flowCookie = cookiePair(startRes.headers()['set-cookie'], 'smarthire_github')!;

    const callbackRes = await request.get(
      `${baseUrl}/api/v1/auth/github/callback?state=${state}&code=valid-code`,
      {
        headers: { cookie: flowCookie, 'sec-fetch-site': 'cross-site' },
        maxRedirects: 0,
      },
    );

    expect(callbackRes.status()).toBe(302);
    expect(callbackRes.headers().location).toBe(`${githubConfig.frontend}/`);
    expect(receivedVerifier).toHaveLength(43);

    const callbackCookies = callbackRes.headers()['set-cookie'];
    const refreshCookie = cookiePair(callbackCookies, 'refreshToken');
    expect(refreshCookie).not.toBeNull();
    expect(callbackCookies).toContain('HttpOnly');

    // Replay with the same flow cookie and state must fail server-side
    const replayRes = await request.get(
      `${baseUrl}/api/v1/auth/github/callback?state=${state}&code=valid-code`,
      {
        headers: { cookie: flowCookie },
        maxRedirects: 0,
      },
    );
    expect(replayRes.status()).toBe(302);
    expect(replayRes.headers().location).toBe(`${githubConfig.frontend}/login?error=github_failed`);
    expect(exchanges).toBe(1);

    // Refresh & Logout work with the issued refresh cookie
    const refreshRes = await request.post(`${baseUrl}/api/v1/auth/refresh`, {
      headers: { cookie: refreshCookie! },
    });
    expect(refreshRes.status()).toBe(200);
    const refreshBody = await refreshRes.json();
    expect(refreshBody.success).toBe(true);
    expect(refreshBody.data.user.email).toBe('ghuser@example.com');

    const rotatedCookie = cookiePair(refreshRes.headers()['set-cookie'], 'refreshToken')!;
    const logoutRes = await request.post(`${baseUrl}/api/v1/auth/logout`, {
      headers: { cookie: rotatedCookie },
    });
    expect(logoutRes.status()).toBe(200);
  } finally {
    await close();
  }
});

test('rejects existing local user with matching email without auto-linking', async ({
  request,
}) => {
  const provider: IGithubProvider = {
    authorizationUrl: (state) => `https://github.com/login/oauth/authorize?state=${state}`,
    exchange: async () => ({
      githubId: '888',
      email: 'local@example.com',
      name: 'Local User',
    }),
  };

  const { baseUrl, userRepo, githubUserRepo, close } = await startTestApp(provider, true);
  try {
    const now = new Date();
    await userRepo.create({
      id: 'local-1',
      name: 'Local User',
      email: 'local@example.com',
      password: 'hashed-password',
      role: 'CANDIDATE',
      status: 'ACTIVE',
      tokenVersion: 0,
      createdAt: now,
      updatedAt: now,
    });

    const startRes = await request.get(`${baseUrl}/api/v1/auth/github`, { maxRedirects: 0 });
    const state = new URL(startRes.headers().location).searchParams.get('state')!;
    const flowCookie = cookiePair(startRes.headers()['set-cookie'], 'smarthire_github')!;

    const callbackRes = await request.get(
      `${baseUrl}/api/v1/auth/github/callback?state=${state}&code=valid-code`,
      {
        headers: { cookie: flowCookie, 'sec-fetch-site': 'cross-site' },
        maxRedirects: 0,
      },
    );

    expect(callbackRes.status()).toBe(302);
    expect(callbackRes.headers().location).toBe(
      `${githubConfig.frontend}/login?error=github_failed`,
    );
    expect(await githubUserRepo.findByGithubId('888')).toBeNull();
  } finally {
    await close();
  }
});
