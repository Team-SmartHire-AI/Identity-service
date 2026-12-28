import assert from 'node:assert/strict';
import { describe, it } from 'vitest';
import { AppError } from '../../src/errors/app.error.js';
import type { User } from '../../src/models/user.model.js';
import type { IAdminProfileRepository } from '../../src/repositories/interfaces/admin/admin-profile.repository.interface.js';
import { AdminProfileService } from '../../src/services/admin/admin-profile.service.js';

function makeAdmin(overrides: Partial<User> = {}): User {
  const now = new Date('2026-01-01T00:00:00.000Z');
  return {
    id: 'admin-1',
    name: 'Platform Admin',
    email: 'admin@smarthire.ai',
    password: 'hashed-current-password',
    role: 'ADMIN',
    status: 'ACTIVE',
    tokenVersion: 1,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

class InMemoryAdminProfileRepository implements IAdminProfileRepository {
  public readonly users = new Map<string, User>();

  public async findAdminById(adminId: string): Promise<User | null> {
    const user = this.users.get(adminId);
    if (!user || user.role !== 'ADMIN') {
      return null;
    }
    return { ...user };
  }

  public async updateAdminName(adminId: string, name: string): Promise<User | null> {
    const user = this.users.get(adminId);
    if (!user || user.role !== 'ADMIN' || user.status !== 'ACTIVE') {
      return null;
    }
    const updated: User = { ...user, name, updatedAt: new Date() };
    this.users.set(adminId, updated);
    return { ...updated };
  }
}

describe('AdminProfileService', () => {
  it('retrieves active admin profile without exposing password or tokenVersion', async () => {
    const repo = new InMemoryAdminProfileRepository();
    repo.users.set('admin-1', makeAdmin());
    const service = new AdminProfileService(repo);

    const profile = await service.getProfile('admin-1');
    assert.equal(profile.id, 'admin-1');
    assert.equal(profile.name, 'Platform Admin');
    assert.equal(profile.email, 'admin@smarthire.ai');
    assert.equal(profile.role, 'ADMIN');
    assert.equal(profile.status, 'ACTIVE');
    assert.equal('password' in profile, false);
    assert.equal('tokenVersion' in profile, false);
  });

  it('rejects getProfile for non-admin or suspended admin', async () => {
    const repo = new InMemoryAdminProfileRepository();
    repo.users.set('cand-1', makeAdmin({ id: 'cand-1', role: 'CANDIDATE' }));
    repo.users.set('susp-1', makeAdmin({ id: 'susp-1', status: 'SUSPENDED' }));
    const service = new AdminProfileService(repo);

    await assert.rejects(() => service.getProfile('cand-1'), AppError);
    await assert.rejects(() => service.getProfile('susp-1'), AppError);
  });

  it('trims and updates admin name', async () => {
    const repo = new InMemoryAdminProfileRepository();
    repo.users.set('admin-1', makeAdmin());
    const service = new AdminProfileService(repo);

    const updated = await service.updateProfile('admin-1', { name: '  Lead Admin  ' });
    assert.equal(updated.name, 'Lead Admin');
    assert.equal('password' in updated, false);
  });
});
