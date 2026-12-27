import { adminCredentials } from './admin-provisioning.service.js';
import type { IPasswordHasher } from './interfaces/password-hasher.interface.js';

const credentials = adminCredentials.pick({ email: true, password: true });

export interface AdminPasswordRepository {
  replaceActiveAdminPassword(email: string, hash: string): Promise<boolean>;
}

export class AdminPasswordService {
  constructor(
    private readonly repository: AdminPasswordRepository,
    private readonly hasher: Pick<IPasswordHasher, 'hash'>,
  ) {}

  async rotate(input: unknown) {
    const { email, password } = credentials.parse(input);
    return this.repository.replaceActiveAdminPassword(email, await this.hasher.hash(password));
  }
}
