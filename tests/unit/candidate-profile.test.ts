import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../src/app.js';
import { createContainer } from '../../src/container.js';
import type { Database } from '../../src/db/index.js';
import type { UserRecord } from '../../src/db/schema/users.schema.js';
import type {
  CandidateProfile,
  CreateCandidateProfileInput,
} from '../../src/models/candidate-profile.model.js';
import { DrizzleCandidateProfileRepository } from '../../src/repositories/implementations/candidate/drizzle-candidate-profile.repository.js';
import type { ICandidateProfileRepository } from '../../src/repositories/interfaces/candidate/candidate-profile.repository.interface.js';
import type { IRefreshTokenRepository } from '../../src/repositories/interfaces/refresh-token.repository.interface.js';
import type { IUserRepository } from '../../src/repositories/interfaces/user.repository.interface.js';
import type { ITokenService } from '../../src/services/interfaces/token.service.interface.js';

function createInMemoryCandidateRepo(userRef: UserRecord): ICandidateProfileRepository {
  const store = new Map<string, CandidateProfile>();
  let seq = 1;

  return {
    async findByUserId(userId) {
      const existing = store.get(userId);
      if (!existing) return null;
      return {
        ...existing,
        name: userRef.name,
        email: userRef.email,
      };
    },
    async create(data: CreateCandidateProfileInput) {
      const now = new Date();
      if (data.name !== undefined) {
        userRef.name = data.name;
      }
      const record: CandidateProfile = {
        id: `cand-profile-${seq++}`,
        userId: data.userId,
        name: userRef.name,
        email: userRef.email,
        headline: data.headline ?? null,
        phone: data.phone ?? null,
        location: data.location ?? null,
        dateOfBirth: data.dateOfBirth ?? null,
        portfolioUrl: data.portfolioUrl ?? null,
        linkedinUrl: data.linkedinUrl ?? null,
        githubUrl: data.githubUrl ?? null,
        about: data.about ?? null,
        createdAt: now,
        updatedAt: now,
      };
      store.set(data.userId, record);
      return record;
    },
    async updateByUserId(userId, data) {
      const existing = store.get(userId);
      if (!existing) return null;
      if (data.name !== undefined) {
        userRef.name = data.name;
      }
      const updated: CandidateProfile = {
        ...existing,
        ...data,
        name: userRef.name,
        email: userRef.email,
        updatedAt: new Date(),
      };
      store.set(userId, updated);
      return updated;
    },
  };
}

function makeUser(overrides: Partial<UserRecord> = {}): UserRecord {
  const now = new Date();
  return {
    id: '33333333-3333-4333-8333-333333333333',
    name: 'Muhammed Mujthab',
    email: 'mujthab@example.com',
    googleSubject: null,
    githubId: null,
    password: 'hashed-password',
    role: 'CANDIDATE',
    status: 'ACTIVE',
    tokenVersion: 1,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

describe('Candidate Profile API', () => {
  const servers: Array<{ close: () => void }> = [];

  afterEach(() => {
    while (servers.length > 0) {
      servers.pop()?.close();
    }
    vi.restoreAllMocks();
  });

  function setupServer(activeUser: UserRecord) {
    const candidateRepo = createInMemoryCandidateRepo(activeUser);
    const sessionId = '44444444-4444-4444-8444-444444444444';

    const userRepository = {
      findById: vi.fn(async (id: string) => (id === activeUser.id ? activeUser : null)),
    } as unknown as IUserRepository;

    const refreshTokenRepository = {
      findById: vi.fn(async (id: string) =>
        id === sessionId
          ? {
              id: sessionId,
              userId: activeUser.id,
              tokenHash: 'hash',
              expiresAt: new Date(Date.now() + 60_000),
              revokedAt: null,
              createdAt: new Date(),
            }
          : null,
      ),
    } as unknown as IRefreshTokenRepository;

    const tokenService = {
      verifyAccessToken: vi.fn((token: string) => {
        if (token === 'valid-candidate-token') {
          return {
            sub: activeUser.id,
            role: activeUser.role,
            tokenVersion: activeUser.tokenVersion,
          };
        }
        return null;
      }),
    } as unknown as ITokenService;

    const container = createContainer({
      userRepository,
      refreshTokenRepository,
      tokenService,
      candidateProfileRepository: candidateRepo,
    });

    const app = createApp(container);
    const server = app.listen(0);
    servers.push(server);
    const port = (server.address() as AddressInfo).port;
    const baseUrl = `http://127.0.0.1:${port}/api/v1/candidate/profile`;
    return { baseUrl, activeUser };
  }

  it('rejects unauthenticated and non-candidate requests', async () => {
    const recruiter = makeUser({ role: 'RECRUITER' });
    const { baseUrl } = setupServer(recruiter);

    const unauthRes = await fetch(baseUrl);
    expect(unauthRes.status).toBe(401);

    const forbiddenRes = await fetch(baseUrl, {
      headers: { Authorization: 'Bearer valid-candidate-token' },
    });
    expect(forbiddenRes.status).toBe(403);
  });

  it('creates, retrieves, and updates candidate profile while updating user name', async () => {
    const candidate = makeUser();
    const { baseUrl } = setupServer(candidate);
    const headers = {
      Authorization: 'Bearer valid-candidate-token',
      'Content-Type': 'application/json',
    };

    const initialGet = await fetch(baseUrl, { headers });
    expect(initialGet.status).toBe(200);
    const initialBody = (await initialGet.json()) as {
      data: { profile: null };
    };
    expect(initialBody.data.profile).toBeNull();

    const createRes = await fetch(baseUrl, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        name: '  Mujthab K  ',
        headline: 'Full-stack developer',
        phone: '9876543210',
        location: 'Kochi, India',
        dateOfBirth: '2001-05-14',
        portfolioUrl: 'https://mujthab.dev',
        linkedinUrl: 'https://linkedin.com/in/mujthab',
        githubUrl: 'https://github.com/mujthab',
        about: 'Building reliable apps.',
      }),
    });

    expect(createRes.status).toBe(201);
    const createBody = (await createRes.json()) as {
      data: { profile: Record<string, unknown> };
    };
    expect(createBody.data.profile.name).toBe('Mujthab K');
    expect(candidate.name).toBe('Mujthab K');
    expect(createBody.data.profile.dateOfBirth).toBe('2001-05-14');
    expect(createBody.data.profile.githubUrl).toBe('https://github.com/mujthab');

    const patchRes = await fetch(baseUrl, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({
        name: 'Muhammed Mujthab',
        phone: '',
        githubUrl: null,
      }),
    });

    expect(patchRes.status).toBe(200);
    const patchBody = (await patchRes.json()) as {
      data: { profile: Record<string, unknown> };
    };
    expect(patchBody.data.profile.name).toBe('Muhammed Mujthab');
    expect(candidate.name).toBe('Muhammed Mujthab');
    expect(patchBody.data.profile.phone).toBeNull();
    expect(patchBody.data.profile.githubUrl).toBeNull();
  });

  it('rejects whitespace-only fields, invalid phone, invalid dob, and invalid URLs', async () => {
    const candidate = makeUser();
    const { baseUrl } = setupServer(candidate);
    const headers = {
      Authorization: 'Bearer valid-candidate-token',
      'Content-Type': 'application/json',
    };

    const invalidRes = await fetch(baseUrl, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        name: '   ',
        headline: '   ',
        phone: 'abc123',
        location: '   ',
        dateOfBirth: '2001-02-30',
        portfolioUrl: 'not-a-url',
        linkedinUrl: 'bad-url',
        githubUrl: 'invalid',
        about: '   ',
      }),
    });

    expect(invalidRes.status).toBe(400);
    const invalidBody = (await invalidRes.json()) as {
      success: boolean;
      error: { details: Array<{ path: string; message: string }> };
    };
    expect(invalidBody.success).toBe(false);
    expect(invalidBody.error.details.length).toBeGreaterThanOrEqual(8);

    const futureDobRes = await fetch(baseUrl, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        dateOfBirth: '2999-01-01',
      }),
    });
    expect(futureDobRes.status).toBe(400);

    const shortPhoneRes = await fetch(baseUrl, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        phone: '12345',
      }),
    });
    expect(shortPhoneRes.status).toBe(400);
    const shortPhoneBody = (await shortPhoneRes.json()) as {
      error: { details: Array<{ message: string }> };
    };
    expect(shortPhoneBody.error.details[0]?.message).toBe('Phone number must be exactly 10 digits');

    const longPhoneRes = await fetch(baseUrl, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        phone: '12345678901',
      }),
    });
    expect(longPhoneRes.status).toBe(400);
    const longPhoneBody = (await longPhoneRes.json()) as {
      error: { details: Array<{ message: string }> };
    };
    expect(longPhoneBody.error.details[0]?.message).toBe('Phone number must be exactly 10 digits');
  });

  it('maps database unique constraint violation (23505) to 409 Conflict during concurrent create', async () => {
    const fakeDb = {
      transaction: async <T>(fn: (tx: unknown) => Promise<T>): Promise<T> => {
        const fakeTx = {
          select: () => ({
            from: () => ({
              where: () => ({
                limit: async () => [{ name: 'Muhammed Mujthab', email: 'mujthab@example.com' }],
              }),
            }),
          }),
          insert: () => ({
            values: () => ({
              returning: async () => {
                const driverError = Object.assign(
                  new Error('duplicate key value violates unique constraint'),
                  { code: '23505' },
                );
                throw Object.assign(new Error('Failed query'), {
                  cause: driverError,
                });
              },
            }),
          }),
        };
        return fn(fakeTx);
      },
    } as unknown as Database;

    const drizzleRepo = new DrizzleCandidateProfileRepository(fakeDb);
    await expect(
      drizzleRepo.create({
        userId: '33333333-3333-4333-8333-333333333333',
      }),
    ).rejects.toMatchObject({ statusCode: 409 });

    const candidate = makeUser();
    const { baseUrl } = setupServer(candidate);
    const headers = {
      Authorization: 'Bearer valid-candidate-token',
      'Content-Type': 'application/json',
    };

    const [firstRes, secondRes] = await Promise.all([
      fetch(baseUrl, {
        method: 'POST',
        headers,
        body: JSON.stringify({ headline: 'Engineer' }),
      }),
      fetch(baseUrl, {
        method: 'POST',
        headers,
        body: JSON.stringify({ headline: 'Engineer' }),
      }),
    ]);

    const statuses = [firstRes.status, secondRes.status].sort();
    expect(statuses).toEqual([201, 409]);
  });
});
