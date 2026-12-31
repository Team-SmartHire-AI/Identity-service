import { eq } from 'drizzle-orm';
import type { Database } from '../../../db/index.js';
import { users } from '../../../db/schema/users.schema.js';
import type { ICandidateAccountRepository } from '../../interfaces/candidate/candidate-account.repository.interface.js';

export class DrizzleCandidateAccountRepository implements ICandidateAccountRepository {
  constructor(private readonly database: Database) {}

  async findByUserId(userId: string) {
    const [account] = await this.database
      .select({
        id: users.id,
        name: users.name,
        role: users.role,
        status: users.status,
        tokenVersion: users.tokenVersion,
      })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);
    return account ?? null;
  }
}
