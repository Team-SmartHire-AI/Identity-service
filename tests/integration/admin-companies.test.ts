import { once } from 'node:events';
import { expect, test } from '@playwright/test';
import { createApp } from '../../src/app.ts';
import { API_ROUTES as routes } from '../../src/constants/index.ts';
import { createContainer } from '../../src/container.ts';
import type { OrganizationProfileRecord } from '../../src/db/schema/organization-profiles.schema.ts';
import type { AdminCompanyTab } from '../../src/dtos/admin/admin-company.dto.ts';
import type { UserStatus } from '../../src/models/user.model.ts';
import type {
  FindRecruitersPageQuery,
  IAdminCompanyRepository,
  RecruiterWithOrganization,
} from '../../src/repositories/interfaces/admin/admin-company.repository.interface.ts';
import { provisionAdmin } from '../admin-account.ts';
import { InMemoryOtpRepository } from '../repositories/in-memory-otp.repository.ts';
import { InMemoryRefreshTokenRepository } from '../repositories/in-memory-refresh-token.repository.ts';
import { InMemoryUserRepository } from '../repositories/in-memory-user.repository.ts';

function mapUserTab(status: UserStatus): Exclude<AdminCompanyTab, 'all'> {
  if (status === 'ACTIVE') return 'verified';
  if (status === 'SUSPENDED') return 'rejected';
  return 'pending';
}

class InMemoryAdminCompanyRepository implements IAdminCompanyRepository {
  private readonly organizations = new Map<string, OrganizationProfileRecord>();

  constructor(private readonly users: InMemoryUserRepository) {}

  public setOrganization(userId: string, organization: OrganizationProfileRecord): void {
    this.organizations.set(userId, organization);
  }

  public async findRecruitersPage(query: FindRecruitersPageQuery) {
    const all = (await this.users.findAll())
      .filter((user) => user.role === 'RECRUITER')
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());

    const stats = {
      total: all.length,
      verified: all.filter((u) => mapUserTab(u.status) === 'verified').length,
      pending: all.filter((u) => mapUserTab(u.status) === 'pending').length,
      rejected: all.filter((u) => mapUserTab(u.status) === 'rejected').length,
      flagged: 0,
    };

    const search = query.search?.trim().toLowerCase() ?? '';
    const filtered = all.filter((user) => {
      if (query.tab !== 'all' && mapUserTab(user.status) !== query.tab) return false;
      if (search) {
        const org = this.organizations.get(user.id);
        return (
          (org?.name.toLowerCase().includes(search) ?? false) ||
          user.name.toLowerCase().includes(search) ||
          user.email.toLowerCase().includes(search)
        );
      }
      return true;
    });

    const total = filtered.length;
    const totalPages = Math.max(1, Math.ceil(total / query.limit));
    const page = Math.min(Math.max(1, query.page), totalPages);
    const start = (page - 1) * query.limit;

    return {
      rows: filtered.slice(start, start + query.limit).map((user) => ({
        user,
        organization: this.organizations.get(user.id) ?? null,
      })),
      total,
      page,
      limit: query.limit,
      totalPages,
      stats,
    };
  }

  public async findRecruiterById(companyId: string): Promise<RecruiterWithOrganization | null> {
    const found = await this.users.findById(companyId);
    return found && found.role === 'RECRUITER'
      ? { user: found, organization: this.organizations.get(found.id) ?? null }
      : null;
  }

  public async updateRecruiterStatus(
    companyId: string,
    status: UserStatus,
    expectedCurrentStatus?: UserStatus,
  ): Promise<RecruiterWithOrganization | null> {
    const found = await this.users.findById(companyId);
    if (!found || found.role !== 'RECRUITER') {
      return null;
    }
    const organization = this.organizations.get(found.id) ?? null;
    if (expectedCurrentStatus && (found.status !== expectedCurrentStatus || !organization)) {
      return null;
    }
    const updated = await this.users.update(companyId, {
      status,
      updatedAt: new Date(),
    });
    return updated ? { user: updated, organization } : null;
  }

  public async deleteRecruiterById(companyId: string): Promise<boolean> {
    const found = await this.users.findById(companyId);
    if (!found || found.role !== 'RECRUITER') {
      return false;
    }
    this.organizations.delete(companyId);
    return this.users.delete(companyId);
  }
}

test('admin companies API enforces admin access and supports list, detail, block/unblock, and delete', async ({
  request,
}) => {
  const users = new InMemoryUserRepository();
  const adminCompanyRepository = new InMemoryAdminCompanyRepository(users);
  const container = createContainer({
    userRepository: users,
    refreshTokenRepository: new InMemoryRefreshTokenRepository(users),
    otpRepository: new InMemoryOtpRepository(users),
    adminCompanyRepository,
  });

  const admin = await provisionAdmin(container);
  const hash = await container.passwordHasher.hash('Password@123');

  const orbit = await users.createUser({
    name: 'Orbit Systems',
    email: 'hr@orbit.com',
    password: hash,
    role: 'RECRUITER',
    status: 'UNVERIFIED',
  });
  const nexa = await users.createUser({
    name: 'Nexa Labs',
    email: 'talent@nexalabs.com',
    password: hash,
    role: 'RECRUITER',
    status: 'ACTIVE',
  });
  const now = new Date();
  adminCompanyRepository.setOrganization(nexa.id, {
    id: '00000000-0000-4000-8000-000000000001',
    userId: nexa.id,
    name: 'Nexa Labs',
    shortDescription: 'AI hiring platform',
    about: 'AI hiring platform for modern teams.',
    location: 'Bengaluru',
    industry: 'Software',
    employeeCount: 50,
    websiteUrl: 'https://nexalabs.com',
    tags: ['ai'],
    logoUrl: null,
    bannerUrl: null,
    createdAt: now,
    updatedAt: now,
  });
  await users.createUser({
    name: 'Suspended Org',
    email: 'ops@suspended.io',
    password: hash,
    role: 'RECRUITER',
    status: 'SUSPENDED',
  });
  await users.createUser({
    name: 'Jane Candidate',
    email: 'jane@example.com',
    password: hash,
    role: 'CANDIDATE',
    status: 'ACTIVE',
  });

  const server = createApp(container).listen(0, '127.0.0.1');
  try {
    await once(server, 'listening');
    const address = server.address();
    if (!address || typeof address === 'string') throw Error('Missing server address');
    const api = 'http://127.0.0.1:' + address.port + routes.API_V1_PREFIX;
    const companiesUrl = api + routes.ADMIN_PREFIX + routes.ADMIN_COMPANIES;

    // Unauthenticated rejected
    expect((await request.get(companiesUrl)).status()).toBe(401);

    // Candidate rejected with 403
    const candLogin = await request.post(api + routes.AUTH_PREFIX + routes.AUTH_LOGIN, {
      data: { email: 'jane@example.com', password: 'Password@123' },
    });
    const candToken = (await candLogin.json()).data.accessToken as string;
    expect(
      (
        await request.get(companiesUrl, {
          headers: { Authorization: `Bearer ${candToken}` },
        })
      ).status(),
    ).toBe(403);

    // Active admin succeeds
    const adminLogin = await request.post(api + routes.ADMIN_PREFIX + routes.AUTH_LOGIN, {
      data: { email: admin.email, password: admin.password },
    });
    const adminToken = (await adminLogin.json()).data.accessToken as string;
    const authHeaders = { Authorization: `Bearer ${adminToken}` };

    const allRes = await request.get(companiesUrl, { headers: authHeaders });
    expect(allRes.status()).toBe(200);
    const allBody = (await allRes.json()) as {
      success: boolean;
      data: {
        companies: Array<Record<string, unknown>>;
        stats: {
          total: number;
          verified: number;
          pending: number;
          rejected: number;
          flagged: number;
        };
      };
    };

    expect(allBody.success).toBe(true);
    expect(allBody.data.stats).toEqual({
      total: 3,
      verified: 1,
      pending: 1,
      rejected: 1,
      flagged: 0,
    });
    expect(allBody.data.companies).toHaveLength(3);
    expect(allBody.data.companies.some((c) => c['name'] === 'Jane Candidate')).toBe(false);
    for (const company of allBody.data.companies) {
      expect(company).not.toHaveProperty('password');
    }

    const filteredRes = await request.get(
      `${companiesUrl}?tab=verified&search=nexa&page=1&limit=20`,
      {
        headers: authHeaders,
      },
    );
    expect(filteredRes.status()).toBe(200);
    const filteredBody = (await filteredRes.json()) as {
      data: {
        companies: Array<{ name: string; domain: string; status: string }>;
        stats: { total: number };
        pagination: { page: number; limit: number; total: number; totalPages: number };
      };
    };
    expect(filteredBody.data.companies).toEqual([
      expect.objectContaining({
        name: 'Nexa Labs',
        domain: 'nexalabs.com',
        status: 'verified',
      }),
    ]);
    expect(filteredBody.data.stats.total).toBe(3);
    expect(filteredBody.data.pagination).toEqual({
      page: 1,
      limit: 20,
      total: 1,
      totalPages: 1,
    });

    const pagedRes = await request.get(`${companiesUrl}?tab=all&page=2&limit=2`, {
      headers: authHeaders,
    });
    expect(pagedRes.status()).toBe(200);
    const pagedBody = (await pagedRes.json()) as {
      data: {
        companies: Array<{ name: string }>;
        pagination: { page: number; limit: number; total: number; totalPages: number };
      };
    };
    expect(pagedBody.data.companies).toHaveLength(1);
    expect(pagedBody.data.pagination).toEqual({
      page: 2,
      limit: 2,
      total: 3,
      totalPages: 2,
    });

    // Detail, block/unblock, and delete
    const detailRes = await request.get(`${companiesUrl}/${orbit.id}`, { headers: authHeaders });
    expect(detailRes.status()).toBe(200);
    const detailBody = (await detailRes.json()) as {
      data: { company: { id: string; name: string; status: string } };
    };
    expect(detailBody.data.company).toMatchObject({
      id: orbit.id,
      name: 'Orbit Systems',
      status: 'pending',
    });

    // Unverified recruiter without organization cannot be blocked or unblocked
    const orbitBlockRes = await request.patch(`${companiesUrl}/${orbit.id}/status`, {
      headers: authHeaders,
      data: { blocked: true },
    });
    expect(orbitBlockRes.status()).toBe(409);

    const orbitUnblockRes = await request.patch(`${companiesUrl}/${orbit.id}/status`, {
      headers: authHeaders,
      data: { blocked: false },
    });
    expect(orbitUnblockRes.status()).toBe(409);

    // Active recruiter with verified organization can be blocked and unblocked
    const blockRes = await request.patch(`${companiesUrl}/${nexa.id}/status`, {
      headers: authHeaders,
      data: { blocked: true },
    });
    expect(blockRes.status()).toBe(200);
    expect((await blockRes.json()).data.company).toMatchObject({
      id: nexa.id,
      accountStatus: 'SUSPENDED',
      status: 'rejected',
    });

    const unblockRes = await request.patch(`${companiesUrl}/${nexa.id}/status`, {
      headers: authHeaders,
      data: { blocked: false },
    });
    expect(unblockRes.status()).toBe(200);
    expect((await unblockRes.json()).data.company).toMatchObject({
      id: nexa.id,
      accountStatus: 'ACTIVE',
      status: 'verified',
    });

    const deleteRes = await request.delete(`${companiesUrl}/${orbit.id}`, {
      headers: authHeaders,
    });
    expect(deleteRes.status()).toBe(200);

    const missingRes = await request.get(`${companiesUrl}/${orbit.id}`, { headers: authHeaders });
    expect(missingRes.status()).toBe(404);
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  }
});
