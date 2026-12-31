import { eq } from 'drizzle-orm';
import type { Database } from '../../db/index.js';
import { users } from '../../db/schema/index.js';
import type { GoogleIdentity } from '../../services/interfaces/google-auth.interface.js';
import type { IGoogleUserRepository } from '../interfaces/google-user.repository.interface.js';

export class DrizzleGoogleUserRepository implements IGoogleUserRepository {
  constructor(private readonly db: Database) {}

  async findBySubject(sub: string) {
    const [user] = await this.db.select().from(users).where(eq(users.googleSubject, sub));
    return user ?? null;
  }

  async createCandidate(identity: GoogleIdentity, passwordHash: string) {
    // Unique email and subject prevent an automatic link to an existing local account.
    const [user] = await this.db
      .insert(users)
      .values({
        email: identity.email,
        name: identity.name || identity.email,
        googleSubject: identity.sub,
        role: 'CANDIDATE',
        status: 'ACTIVE',
        password: passwordHash,
      })
      .onConflictDoNothing()
      .returning();
    return user ?? null;
  }
}
