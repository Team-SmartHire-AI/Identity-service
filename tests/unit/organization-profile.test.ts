import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../src/app';
import { createContainer } from '../../src/container';
import type { Database } from '../../src/db/index';
import type {
  CreateOrganizationProfileInput,
  OrganizationProfile,
} from '../../src/models/organization-profile.model';
import type { UserRecord } from '../../src/db/schema/users.schema';
import { DrizzleOrganizationProfileRepository } from '../../src/repositories/implementations/organization/drizzle-organization-profile.repository';
import type { IOrganizationProfileRepository } from '../../src/repositories/interfaces/organization/organization-profile.repository.interface';
import type { IRefreshTokenRepository } from '../../src/repositories/interfaces/refresh-token.repository.interface';
import type { IUserRepository } from '../../src/repositories/interfaces/user.repository.interface';
import type { ITokenService } from '../../src/services/interfaces/token.service.interface';

function createInMemoryOrgRepo(): IOrganizationProfileRepository {
  const store = new Map<string, OrganizationProfile>();
  let seq = 1;

  return {
    async findByUserId(userId) {
      return store.get(userId) ?? null;
    },
    async create(data: CreateOrganizationProfileInput) {
      const now = new Date();
      const record: OrganizationProfile = {
        id: `org-profile-${seq++}`,
        userId: data.userId,
        name: data.name,
        shortDescription: data.shortDescription,
        about: data.about,
        location: data.location,
        industry: data.industry,
        employeeCount: data.employeeCount ?? null,
        websiteUrl: data.websiteUrl ?? null,
        tags: Array.isArray(data.tags) ? [...data.tags] : [],
        logoUrl: data.logoUrl ?? null,
        bannerUrl: data.bannerUrl ?? null,
        createdAt: now,
        updatedAt: now,
      };
      store.set(data.userId, record);
      return record;
    },
    async updateByUserId(userId, data) {
      const existing = store.get(userId);
      if (!existing) return null;
      const updated: OrganizationProfile = {
        ...existing,
        ...data,
        tags: data.tags !== undefined ? [...data.tags] : existing.tags,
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
    id: '11111111-1111-4111-8111-111111111111',
    name: 'Recruiter One',
    email: 'recruiter@nexalabs.com',
    googleSubject: null,
    githubId: null,
    password: 'hashed-password',
    role: 'RECRUITER',
    status: 'ACTIVE',
    tokenVersion: 1,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

describe('Organization Profile API', () => {
  const servers: Array<{ close: () => void }> = [];

  afterEach(() => {
    while (servers.length > 0) {
      servers.pop()?.close();
    }
    vi.restoreAllMocks();
  });

  function setupServer(activeUser: UserRecord) {
    const orgRepo = createInMemoryOrgRepo();
    const sessionId = '22222222-2222-4222-8222-222222222222';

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
        if (token === 'valid-token') {
          return {
            sub: activeUser.id,
            role: activeUser.role,
            tokenVersion: activeUser.tokenVersion,
            sessionId,
          };
        }
        if (token === 'recruiter-token-without-session-id') {
          return {
            sub: activeUser.id,
            role: activeUser.role,
            tokenVersion: activeUser.tokenVersion,
          };
        }
        return null;
      }),
    } as unknown as ITokenService;

    const organizationTransactionManager = {
      runInOrganizationTransaction: vi.fn(async (_orgId: string, work) =>
        work({
          roleRepository: {
            ensureSystemRoles: vi.fn(async () => ({
              OWNER: { id: 'role-owner' },
              MANAGER: { id: 'role-manager' },
              RECRUITER: { id: 'role-recruiter' },
            })),
          },
          permissionRepository: {},
          membershipRepository: {
            createOrActivate: vi.fn(async () => ({})),
          },
          auditLogRepository: {},
        }),
      ),
    } as never;

    const container = createContainer({
      userRepository,
      refreshTokenRepository,
      tokenService,
      organizationProfileRepository: orgRepo,
      organizationTransactionManager,
    });

    const app = createApp(container);
    const server = app.listen(0);
    servers.push(server);
    const port = (server.address() as AddressInfo).port;
    const baseUrl = `http://127.0.0.1:${port}/api/v1/organization/profile`;
    return { baseUrl };
  }

  it('rejects unauthenticated and non-recruiter requests', async () => {
    const candidate = makeUser({ role: 'CANDIDATE' });
    const { baseUrl } = setupServer(candidate);

    const unauthRes = await fetch(baseUrl);
    expect(unauthRes.status).toBe(401);

    const forbiddenRes = await fetch(baseUrl, {
      headers: { Authorization: 'Bearer valid-token' },
    });
    expect(forbiddenRes.status).toBe(403);
  });

  it('allows recruiter access tokens without sessionId (matching LoginSessionService)', async () => {
    const recruiter = makeUser();
    const { baseUrl } = setupServer(recruiter);

    const res = await fetch(baseUrl, {
      headers: { Authorization: 'Bearer recruiter-token-without-session-id' },
    });
    expect(res.status).toBe(200);
  });

  it('creates, retrieves, and updates organization profile with Quill HTML and nullable images', async () => {
    const recruiter = makeUser();
    const { baseUrl } = setupServer(recruiter);
    const headers = {
      Authorization: 'Bearer valid-token',
      'Content-Type': 'application/json',
    };

    const initialGet = await fetch(baseUrl, { headers });
    expect(initialGet.status).toBe(200);
    const initialBody = (await initialGet.json()) as {
      data: { profile: null };
    };
    expect(initialBody.data.profile).toBeNull();

    const quillHtml =
      '<h1>Nexa Labs</h1><p><strong>Modern</strong> <small class="ql-small-text">engineering</small></p><ul><li>AI</li></ul>';

    const createRes = await fetch(baseUrl, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        name: '  Nexa Labs  ',
        shortDescription: 'Building digital products',
        about: quillHtml,
        location: 'Kochi, India',
        industry: 'Information Technology',
        employeeCount: 45,
        websiteUrl: 'https://nexalabs.com',
        tags: ['Web Development', 'Cloud'],
      }),
    });

    expect(createRes.status).toBe(201);
    const createBody = (await createRes.json()) as {
      success: boolean;
      message: string;
      data: { profile: Record<string, unknown> };
    };
    expect(createBody.success).toBe(true);
    expect(createBody.data.profile.name).toBe('Nexa Labs');
    expect(createBody.data.profile.about).toBe(quillHtml);
    expect(createBody.data.profile.employeeCount).toBe(45);
    expect(createBody.data.profile.logoUrl).toBeNull();
    expect(createBody.data.profile.bannerUrl).toBeNull();

    const duplicateCreate = await fetch(baseUrl, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        name: 'Nexa Labs',
        shortDescription: 'Duplicate',
        about: '<p>Duplicate</p>',
        location: 'Kochi',
        industry: 'IT',
      }),
    });
    expect(duplicateCreate.status).toBe(409);

    const updateRes = await fetch(baseUrl, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({
        name: 'Nexa Labs Global',
        employeeCount: null,
        websiteUrl: '',
      }),
    });
    expect(updateRes.status).toBe(200);
    const updateBody = (await updateRes.json()) as {
      data: { profile: Record<string, unknown> };
    };
    expect(updateBody.data.profile.name).toBe('Nexa Labs Global');
    expect(updateBody.data.profile.employeeCount).toBeNull();
    expect(updateBody.data.profile.websiteUrl).toBeNull();
  });

  it('rejects whitespace-only fields, empty Quill HTML, invalid employeeCount, and invalid websiteUrl', async () => {
    const recruiter = makeUser();
    const { baseUrl } = setupServer(recruiter);
    const headers = {
      Authorization: 'Bearer valid-token',
      'Content-Type': 'application/json',
    };

    const invalidRes = await fetch(baseUrl, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        name: '   ',
        shortDescription: '   ',
        about: '<p><br></p>',
        location: '   ',
        industry: '   ',
        employeeCount: -3,
        websiteUrl: 'not-a-url',
        tags: ['   '],
      }),
    });

    expect(invalidRes.status).toBe(400);
    const invalidBody = (await invalidRes.json()) as {
      success: boolean;
      error: { details: Array<{ field: string; message: string }> };
    };
    expect(invalidBody.success).toBe(false);
    expect(invalidBody.error.details.length).toBeGreaterThanOrEqual(6);
  });

  it('sanitizes unsafe HTML in about and rejects script-only about payloads', async () => {
    const recruiter = makeUser();
    const { baseUrl } = setupServer(recruiter);
    const headers = {
      Authorization: 'Bearer valid-token',
      'Content-Type': 'application/json',
    };

    const scriptOnlyRes = await fetch(baseUrl, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        name: 'Nexa Labs',
        shortDescription: 'Building digital products',
        about: '<script>alert("xss")</script>',
        location: 'Kochi, India',
        industry: 'Information Technology',
      }),
    });
    expect(scriptOnlyRes.status).toBe(400);

    const mixedRes = await fetch(baseUrl, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        name: 'Nexa Labs',
        shortDescription: 'Building digital products',
        about:
          '<h1>About</h1><p onclick="evil()">Safe <small class="ql-small-text">note</small></p><script>alert(1)</script><img src="x" onerror="evil()">',
        location: 'Kochi, India',
        industry: 'Information Technology',
      }),
    });
    expect(mixedRes.status).toBe(201);
    const mixedBody = (await mixedRes.json()) as {
      data: { profile: { about: string } };
    };
    expect(mixedBody.data.profile.about).toBe(
      '<h1>About</h1><p>Safe <small class="ql-small-text">note</small></p>',
    );
  });

  it('maps database unique constraint violation (23505) to 409 Conflict during concurrent create', async () => {
    const fakeDb = {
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
    } as unknown as Database;

    const drizzleRepo = new DrizzleOrganizationProfileRepository(fakeDb);
    const input: CreateOrganizationProfileInput = {
      userId: '11111111-1111-4111-8111-111111111111',
      name: 'Nexa Labs',
      shortDescription: 'Building digital products',
      about: '<p>About</p>',
      location: 'Kochi, India',
      industry: 'Information Technology',
    };

    await expect(drizzleRepo.create(input)).rejects.toMatchObject({
      statusCode: 409,
    });

    const recruiter = makeUser();
    const { baseUrl } = setupServer(recruiter);
    const headers = {
      Authorization: 'Bearer valid-token',
      'Content-Type': 'application/json',
    };

    const [firstRes, secondRes] = await Promise.all([
      fetch(baseUrl, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          name: 'Nexa Labs',
          shortDescription: 'Building digital products',
          about: '<p>About</p>',
          location: 'Kochi, India',
          industry: 'Information Technology',
        }),
      }),
      fetch(baseUrl, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          name: 'Nexa Labs',
          shortDescription: 'Building digital products',
          about: '<p>About</p>',
          location: 'Kochi, India',
          industry: 'Information Technology',
        }),
      }),
    ]);

    const statuses = [firstRes.status, secondRes.status].sort();
    expect(statuses).toEqual([201, 409]);

    const maxEmployeeRes = await fetch(baseUrl, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({
        employeeCount: 10_000_001,
      }),
    });
    expect(maxEmployeeRes.status).toBe(400);
  });
});
