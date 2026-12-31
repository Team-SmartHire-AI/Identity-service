import { eq } from 'drizzle-orm';
import type { Database } from '../../db/index.ts';
import { users } from '../../db/schema/index.ts';
import type { User } from '../../models/user.model.ts';
import type { GithubIdentity } from '../../services/interfaces/github-auth.interface.ts';
import type { IGithubUserRepository } from '../interfaces/github-user.repository.interface.ts';

export class DrizzleGithubUserRepository implements IGithubUserRepository {
  constructor(private readonly db: Database) {}

  public async findByGithubId(githubId: string): Promise<User | null> {
    const [user] = await this.db.select().from(users).where(eq(users.githubId, githubId)).limit(1);
    return user ?? null;
  }

  public async createCandidate(
    identity: GithubIdentity,
    passwordHash: string,
  ): Promise<User | null> {
    // Unique email and githubId prevent an automatic link to an existing local or Google account.
    const [user] = await this.db
      .insert(users)
      .values({
        email: identity.email,
        name: identity.name || identity.email,
        githubId: identity.githubId,
        role: 'CANDIDATE',
        status: 'ACTIVE',
        password: passwordHash,
      })
      .onConflictDoNothing()
      .returning();
    return user ?? null;
  }
}
