import { scryptSync } from 'node:crypto';
import { expect, it, vi } from 'vitest';
import { AdminProvisioningService } from '../../src/services/admin-provisioning.service.ts';
import { AdminLoginService } from '../../src/services/admin-login.service.ts';
import { ScryptPasswordHasher } from '../../src/services/password-hasher.service.ts';
import { InMemoryUserRepository } from '../repositories/in-memory-user.repository.ts';

const input = { email: 'admin@example.test', password: 'Example-code-0937!' };

it('only provisions a new admin and keeps existing credentials and suspension intact', async () => {
  const users = new InMemoryUserRepository();
  const hash = vi.fn().mockResolvedValue('stored-hash');
  const service = new AdminProvisioningService(users, { hash });
  await expect(service.provision({ ...input, password: 'short' })).rejects.toThrow();
  await expect(service.provision(input)).resolves.toMatchObject({ status: 'created' });
  const admin = await users.findByEmail(input.email);
  expect(admin).toMatchObject({ password: 'stored-hash', role: 'ADMIN', status: 'ACTIVE' });
  await expect(service.provision(input)).resolves.toMatchObject({ status: 'existing' });
  await users.update(admin!.id, { status: 'SUSPENDED' });
  await expect(service.provision(input)).resolves.toMatchObject({ status: 'conflict' });
  expect((await users.findByEmail(input.email))?.status).toBe('SUSPENDED');
  expect(hash).toHaveBeenCalledTimes(1);
});

it.each(['CANDIDATE', 'RECRUITER'] as const)(
  'never converts a %s account into an admin',
  async (role) => {
    const users = new InMemoryUserRepository();
    await users.createUser({ email: input.email, name: 'Existing', role, password: 'hash' });
    const hash = vi.fn();
    const service = new AdminProvisioningService(users, { hash });
    await expect(service.provision(input)).resolves.toMatchObject({ status: 'conflict' });
    expect(hash).not.toHaveBeenCalled();
    expect((await users.findByEmail(input.email))?.role).toBe(role);
  },
);

it('performs password work and denies unknown admin emails without creating a session', async () => {
  const hash = vi.fn();
  const create = vi.fn();
  const service = new AdminLoginService(
    { findByEmail: async () => null },
    { hash, verify: vi.fn() },
    { create },
  );
  await expect(service.login(input)).rejects.toMatchObject({ statusCode: 401 });
  expect(hash).toHaveBeenCalledOnce();
  expect(create).not.toHaveBeenCalled();
});

it('verifies legacy and current scrypt records', async () => {
  const hasher = new ScryptPasswordHasher();
  const salt = 'a'.repeat(32);
  const legacy = salt + ':' + scryptSync(input.password, salt, 64).toString('hex');
  expect(await hasher.verify(input.password, legacy)).toBe(true);
  expect(await hasher.verify('wrong', legacy)).toBe(false);
  const current = await hasher.hash(input.password);
  expect(current.startsWith('scrypt-v2:')).toBe(true);
  expect(await hasher.verify(input.password, current)).toBe(true);
  expect(await hasher.verify('wrong', current)).toBe(false);
});
