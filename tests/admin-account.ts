import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import type { AppContainer } from '../src/container.js';
import { AdminProvisioningService } from '../src/services/admin-provisioning.service.js';

export async function provisionAdmin({
  userRepository,
  passwordHasher,
}: Pick<AppContainer, 'userRepository' | 'passwordHasher'>) {
  const credentials = {
    email: randomUUID() + '@example.invalid',
    password: randomBytes(13).toString('base64url') + '!8',
  };
  const result = await new AdminProvisioningService(userRepository, passwordHasher).provision(
    credentials,
  );
  assert.equal(result.status, 'created');
  return { ...credentials, id: result.id };
}
