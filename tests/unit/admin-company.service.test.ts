import { describe, expect, it } from 'vitest';
import { AppError } from '../../src/errors/app.error.js';
import type { User, UserStatus } from '../../src/models/user.model.js';
import type { IAdminCompanyRepository } from '../../src/repositories/interfaces/admin/admin-company.repository.interface.js';
import { AdminCompanyService } from '../../src/services/admin/admin-company.service.js';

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

function createFakeRepo(initial: User[]): IAdminCompanyRepository {
  let rows = [...initial];
  return {
    findAllRecruiters: async () => rows.filter((u) => u.role === 'RECRUITER'),
    findRecruiterById: async (id) =>
      rows.find((u) => u.id === id && u.role === 'RECRUITER') ?? null,
    updateRecruiterStatus: async (id, status: UserStatus) => {
      const idx = rows.findIndex((u) => u.id === id && u.role === 'RECRUITER');
      if (idx === -1) return null;
      const updated = { ...rows[idx]!, status };
      rows[idx] = updated;
      return updated;
    },
    deleteRecruiterById: async (id) => {
      const before = rows.length;
      rows = rows.filter((u) => !(u.id === id && u.role === 'RECRUITER'));
      return rows.length < before;
    },
  };
}

describe('AdminCompanyService', () => {
  it('maps recruiter database records to company applications, computes real stats, and filters by tab/search', async () => {
    const recruiters: User[] = [
      makeRecruiter({
        id: 'rec-1',
        name: 'Orbit Systems',
        email: 'hr@orbit.com',
        status: 'UNVERIFIED',
      }),
      makeRecruiter({
        id: 'rec-2',
        name: 'Nexa Labs',
        email: 'jobs@nexalabs.com',
        status: 'ACTIVE',
      }),
      makeRecruiter({
        id: 'rec-3',
        name: 'Closed Corp',
        email: 'ops@closed.org',
        status: 'SUSPENDED',
      }),
    ];

    const service = new AdminCompanyService(createFakeRepo(recruiters));

    const allResult = await service.listCompanies();
    expect(allResult.stats).toEqual({
      total: 3,
      verified: 1,
      pending: 1,
      rejected: 1,
      flagged: 0,
    });
    expect(allResult.companies).toHaveLength(3);
    expect(allResult.companies[0]).toMatchObject({
      id: 'rec-1',
      name: 'Orbit Systems',
      email: 'hr@orbit.com',
      domain: 'orbit.com',
      accountStatus: 'UNVERIFIED',
      status: 'pending',
    });
    expect(allResult.companies[0]).not.toHaveProperty('password');

    const pendingFiltered = await service.listCompanies({ tab: 'pending', search: 'orbit.com' });
    expect(pendingFiltered.companies.map((c) => c.id)).toEqual(['rec-1']);
    expect(pendingFiltered.stats.total).toBe(3);

    const verifiedFiltered = await service.listCompanies({ tab: 'verified' });
    expect(verifiedFiltered.companies.map((c) => c.id)).toEqual(['rec-2']);

    const rejectedFiltered = await service.listCompanies({ tab: 'rejected' });
    expect(rejectedFiltered.companies.map((c) => c.id)).toEqual(['rec-3']);
  });

  it('gets, blocks/unblocks, and deletes a recruiter company and throws 404 when missing', async () => {
    const service = new AdminCompanyService(
      createFakeRepo([
        makeRecruiter({ id: 'rec-1', name: 'Orbit Systems', status: 'ACTIVE' }),
      ]),
    );

    const fetched = await service.getCompanyById('rec-1');
    expect(fetched.status).toBe('verified');
    expect(fetched).not.toHaveProperty('password');

    const blocked = await service.updateCompanyStatus('rec-1', { blocked: true });
    expect(blocked.accountStatus).toBe('SUSPENDED');
    expect(blocked.status).toBe('rejected');

    const unblocked = await service.updateCompanyStatus('rec-1', { blocked: false });
    expect(unblocked.accountStatus).toBe('ACTIVE');
    expect(unblocked.status).toBe('verified');

    await service.deleteCompany('rec-1');
    await expect(service.getCompanyById('rec-1')).rejects.toBeInstanceOf(AppError);
    await expect(
      service.updateCompanyStatus('rec-1', { blocked: true }),
    ).rejects.toBeInstanceOf(AppError);
    await expect(service.deleteCompany('rec-1')).rejects.toBeInstanceOf(AppError);
  });
});
