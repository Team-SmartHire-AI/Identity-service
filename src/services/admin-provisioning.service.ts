import type { IUserRepository } from '../repositories/interfaces/user.repository.interface.js';
import type { IPasswordHasher } from './interfaces/password-hasher.interface.js';
import { passwordPolicySchema } from '../validators/auth.validator.js';
import { z } from 'zod';

export const adminCredentials = z.object({
  email: z.string().trim().toLowerCase().email().max(255),
  name: z.string().trim().min(2).max(255).default('Platform Admin'),
  password: passwordPolicySchema.min(15),
});

// Only the operator CLI constructs this service. The HTTP container cannot provision admins.
export class AdminProvisioningService {
  constructor(
    private readonly users: Pick<IUserRepository, 'findByEmail' | 'createUser'>,
    private readonly hasher: Pick<IPasswordHasher, 'hash'>,
  ) {}

  async provision(input: z.input<typeof adminCredentials>) {
    const { email, name, password } = adminCredentials.parse(input);
    const existing = await this.users.findByEmail(email);
    if (existing) {
      return existing.role === 'ADMIN' && existing.status === 'ACTIVE'
        ? { status: 'existing' as const }
        : { status: 'conflict' as const };
    }
    const admin = await this.users.createUser({
      email,
      name,
      password: await this.hasher.hash(password),
      role: 'ADMIN',
      status: 'ACTIVE',
    });
    return { status: 'created' as const, id: admin.id };
  }
}
