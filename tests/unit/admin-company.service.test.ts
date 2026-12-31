import { describe, expect, it } from 'vitest';
import type { OrganizationProfileRecord } from '../../src/db/schema/organization-profiles.schema.ts';
import type { AdminCompanyTab } from '../../src/dtos/admin/admin-company.dto.ts';
import { AppError } from '../../src/errors/app.error.ts';
import type { User, UserStatus } from '../../src/models/user.model.ts';
import type {
  FindRecruitersPageQuery,
  IAdminCompanyRepository,
  RecruiterWithOrganization,
} from '../../src/repositories/interfaces/admin/admin-company.repository.interface.ts';
import { AdminCompanyService } from '../../src/services/admin/admin-company.service.ts';

function makeRecruiter(overrides: Partial<User> = {}): User {
  const now = new Date('2026-01-15T10:00:00.000Z');
  return {
    id: 'rec-1',
    name: 'Orbit Systems',
    email: 'hr@orbit.com',
    password: 'hashed-password',
    role: 'RECRUITER',
    status: 'UNVERIFIED',
    tokenVersion: 1,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

function makeOrganizationProfile(
  overrides: Partial<OrganizationProfileRecord> = {},
): OrganizationProfileRecord {
  const now = new Date('2026-01-16T10:00:00.000Z');
  return {
    id: 'org-1',
    userId: 'rec-1',
    name: 'Orbit Systems Inc.',
    shortDescription: 'Cloud platform',
    about: 'Cloud infrastructure platform.',
    location: 'Bengaluru',
    industry: 'Software',
    employeeCount: 120,
    websiteUrl: 'https://orbit.com',
    tags: ['cloud', 'saas'],
    logoUrl: null,
    bannerUrl: null,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

function effectiveTab(row: RecruiterWithOrganization): Exclude<AdminCompanyTab, 'all'> {
  if (row.user.status === 'ACTIVE') return 'verified';
  if (row.user.status === 'SUSPENDED') return 'rejected';
  return 'pending';
}

function createFakeRepo(initial: RecruiterWithOrganization[]): IAdminCompanyRepository {
  let rows = [...initial];
  return {
    findRecruitersPage: async (query: FindRecruitersPageQuery) => {
      const recruiters = rows.filter((r) => r.user.role === 'RECRUITER');
      const stats = {
        total: recruiters.length,
        verified: recruiters.filter((r) => effectiveTab(r) === 'verified').length,
        pending: recruiters.filter((r) => effectiveTab(r) === 'pending').length,
        rejected: recruiters.filter((r) => effectiveTab(r) === 'rejected').length,
        flagged: 0,
      };
      const search = query.search?.trim().toLowerCase() ?? '';
      const filtered = recruiters.filter((row) => {
        if (query.tab !== 'all' && effectiveTab(row) !== query.tab) return false;
        if (search) {
          const orgName = row.organization?.name.toLowerCase() ?? '';
          const orgLocation = row.organization?.location.toLowerCase() ?? '';
          const orgIndustry = row.organization?.industry.toLowerCase() ?? '';
          const orgWebsite = row.organization?.websiteUrl?.toLowerCase() ?? '';
          return (
            orgName.includes(search) ||
            row.user.name.toLowerCase().includes(search) ||
            row.user.email.toLowerCase().includes(search) ||
            orgLocation.includes(search) ||
            orgIndustry.includes(search) ||
            orgWebsite.includes(search)
          );
        }
        return true;
      });
      const total = filtered.length;
      const totalPages = Math.max(1, Math.ceil(total / query.limit));
      const page = Math.min(Math.max(1, query.page), totalPages);
      const start = (page - 1) * query.limit;
      return {
        rows: filtered.slice(start, start + query.limit),
        total,
        page,
        limit: query.limit,
        totalPages,
        stats,
      };
    },
    findRecruiterById: async (id) =>
      rows.find((r) => r.user.id === id && r.user.role === 'RECRUITER') ?? null,
    updateRecruiterStatus: async (id, status: UserStatus, expectedCurrentStatus?: UserStatus) => {
      const idx = rows.findIndex((r) => r.user.id === id && r.user.role === 'RECRUITER');
      if (idx === -1) return null;
      const current = rows[idx]!;
      if (
        expectedCurrentStatus &&
        (current.user.status !== expectedCurrentStatus || current.organization === null)
      ) {
        return null;
      }
      const updated: RecruiterWithOrganization = {
        user: { ...current.user, status },
        organization: current.organization,
      };
      rows[idx] = updated;
      return updated;
    },
    deleteRecruiterById: async (id) => {
      const before = rows.length;
      rows = rows.filter((r) => !(r.user.id === id && r.user.role === 'RECRUITER'));
      return rows.length < before;
    },
  };
}

describe('AdminCompanyService', () => {
  it('supports server-side pagination, filtering, search, and organization_profiles fallback', async () => {
    const recruiters: RecruiterWithOrganization[] = [
      {
        user: makeRecruiter({
          id: 'rec-1',
          name: 'Orbit Owner',
          email: 'owner@orbit.com',
          status: 'UNVERIFIED',
        }),
        organization: makeOrganizationProfile({
          id: 'org-1',
          userId: 'rec-1',
        }),
      },
      {
        user: makeRecruiter({
          id: 'rec-2',
          name: 'Nexa Labs',
          email: 'jobs@nexalabs.com',
          status: 'ACTIVE',
        }),
        organization: null,
      },
      {
        user: makeRecruiter({
          id: 'rec-3',
          name: 'Closed Corp',
          email: 'ops@closed.org',
          status: 'SUSPENDED',
        }),
        organization: null,
      },
    ];

    const service = new AdminCompanyService(createFakeRepo(recruiters));

    const allResult = await service.listCompanies({ page: 1, limit: 2 });
    expect(allResult.stats).toEqual({
      total: 3,
      verified: 1,
      pending: 1,
      rejected: 1,
      flagged: 0,
    });
    expect(allResult.pagination).toEqual({
      page: 1,
      limit: 2,
      total: 3,
      totalPages: 2,
    });
    expect(allResult.companies).toHaveLength(2);
    expect(allResult.companies[0]).toMatchObject({
      id: 'rec-1',
      organizationId: 'org-1',
      name: 'Orbit Systems Inc.',
      email: 'owner@orbit.com',
      domain: 'orbit.com',
      website: 'https://orbit.com',
      description: 'Cloud infrastructure platform.',
      shortDescription: 'Cloud platform',
      location: 'Bengaluru',
      industry: 'Software',
      employeeCount: 120,
      tags: ['cloud', 'saas'],
      owner: {
        id: 'rec-1',
        name: 'Orbit Owner',
        email: 'owner@orbit.com',
      },
      accountStatus: 'UNVERIFIED',
      organizationStatus: 'PENDING',
      status: 'pending',
    });
    expect(allResult.companies[1]).toMatchObject({
      id: 'rec-2',
      organizationId: null,
      name: 'Nexa Labs',
      website: null,
      description: null,
      organizationStatus: null,
      status: 'verified',
    });

    const page2 = await service.listCompanies({ page: 2, limit: 2 });
    expect(page2.companies.map((c) => c.id)).toEqual(['rec-3']);

    const pendingFiltered = await service.listCompanies({
      tab: 'pending',
      search: 'bengaluru',
    });
    expect(pendingFiltered.companies.map((c) => c.id)).toEqual(['rec-1']);
    expect(pendingFiltered.pagination.total).toBe(1);
    expect(pendingFiltered.stats.total).toBe(3);
  });

  it('gets, blocks/unblocks, and deletes a recruiter company and throws 404 when missing', async () => {
    const service = new AdminCompanyService(
      createFakeRepo([
        {
          user: makeRecruiter({
            id: 'rec-1',
            name: 'Orbit Systems',
            status: 'ACTIVE',
          }),
          organization: makeOrganizationProfile({
            id: 'org-1',
            userId: 'rec-1',
          }),
        },
      ]),
    );

    const fetched = await service.getCompanyById('rec-1');
    expect(fetched.status).toBe('verified');
    expect(fetched.website).toBe('https://orbit.com');
    expect(fetched).not.toHaveProperty('password');

    const blocked = await service.updateCompanyStatus('rec-1', { blocked: true });
    expect(blocked.accountStatus).toBe('SUSPENDED');
    expect(blocked.organizationStatus).toBe('SUSPENDED');
    expect(blocked.status).toBe('rejected');

    const unblocked = await service.updateCompanyStatus('rec-1', {
      blocked: false,
    });
    expect(unblocked.accountStatus).toBe('ACTIVE');
    expect(unblocked.organizationStatus).toBe('VERIFIED');
    expect(unblocked.status).toBe('verified');

    await service.deleteCompany('rec-1');
    await expect(service.getCompanyById('rec-1')).rejects.toBeInstanceOf(AppError);
    await expect(service.updateCompanyStatus('rec-1', { blocked: true })).rejects.toBeInstanceOf(
      AppError,
    );
    await expect(service.deleteCompany('rec-1')).rejects.toBeInstanceOf(AppError);
  });

  it('allows blocking only ACTIVE recruiters with organizations and prevents unblocking from bypassing verification', async () => {
    const service = new AdminCompanyService(
      createFakeRepo([
        {
          user: makeRecruiter({
            id: 'unverified-with-org',
            status: 'UNVERIFIED',
          }),
          organization: makeOrganizationProfile({
            id: 'org-u',
            userId: 'unverified-with-org',
          }),
        },
        {
          user: makeRecruiter({
            id: 'invited-with-org',
            status: 'INVITED',
          }),
          organization: makeOrganizationProfile({
            id: 'org-i',
            userId: 'invited-with-org',
          }),
        },
        {
          user: makeRecruiter({
            id: 'active-no-org',
            status: 'ACTIVE',
          }),
          organization: null,
        },
        {
          user: makeRecruiter({
            id: 'suspended-no-org',
            status: 'SUSPENDED',
          }),
          organization: null,
        },
        {
          user: makeRecruiter({
            id: 'active-with-org',
            status: 'ACTIVE',
          }),
          organization: makeOrganizationProfile({
            id: 'org-a',
            userId: 'active-with-org',
          }),
        },
      ]),
    );

    // Unverified or invited recruiters cannot be blocked or unblocked (no bypass of OTP verification)
    await expect(
      service.updateCompanyStatus('unverified-with-org', { blocked: true }),
    ).rejects.toMatchObject({ statusCode: 409 });
    await expect(
      service.updateCompanyStatus('unverified-with-org', { blocked: false }),
    ).rejects.toMatchObject({ statusCode: 409 });
    await expect(
      service.updateCompanyStatus('invited-with-org', { blocked: true }),
    ).rejects.toMatchObject({ statusCode: 409 });
    await expect(
      service.updateCompanyStatus('invited-with-org', { blocked: false }),
    ).rejects.toMatchObject({ statusCode: 409 });

    // Recruiters without an organization profile cannot be blocked or unblocked (no bypass of org verification)
    await expect(
      service.updateCompanyStatus('active-no-org', { blocked: true }),
    ).rejects.toMatchObject({ statusCode: 409 });
    await expect(
      service.updateCompanyStatus('suspended-no-org', { blocked: false }),
    ).rejects.toMatchObject({ statusCode: 409 });

    // Already-active recruiter cannot be unblocked again
    await expect(
      service.updateCompanyStatus('active-with-org', { blocked: false }),
    ).rejects.toMatchObject({ statusCode: 409 });

    // Active recruiter with verified organization can be blocked, then unblocked
    const blocked = await service.updateCompanyStatus('active-with-org', { blocked: true });
    expect(blocked.accountStatus).toBe('SUSPENDED');
    await expect(
      service.updateCompanyStatus('active-with-org', { blocked: true }),
    ).rejects.toMatchObject({ statusCode: 409 });

    const unblocked = await service.updateCompanyStatus('active-with-org', { blocked: false });
    expect(unblocked.accountStatus).toBe('ACTIVE');
  });
});
