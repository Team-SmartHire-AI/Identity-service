import { and, eq, gt, isNull, lte } from 'drizzle-orm';
import type { Database } from '../../db/index.js';
import { oauthStates } from '../../db/schema/index.js';
import type {
  CreateOAuthStateInput,
  IOAuthStateRepository,
} from '../interfaces/oauth-state.repository.interface.js';

export class DrizzleOAuthStateRepository implements IOAuthStateRepository {
  constructor(private readonly db: Database) {}

  public async create(input: CreateOAuthStateInput): Promise<void> {
    await this.db.insert(oauthStates).values({
      provider: input.provider,
      stateHash: input.stateHash,
      expiresAt: input.expiresAt,
    });
  }

  public async consumeIfValid(provider: string, stateHash: string, now: Date): Promise<boolean> {
    const [consumed] = await this.db
      .update(oauthStates)
      .set({ consumedAt: now })
      .where(
        and(
          eq(oauthStates.provider, provider),
          eq(oauthStates.stateHash, stateHash),
          isNull(oauthStates.consumedAt),
          gt(oauthStates.expiresAt, now),
        ),
      )
      .returning({ id: oauthStates.id });

    return Boolean(consumed);
  }

  public async deleteExpired(now: Date): Promise<void> {
    await this.db.delete(oauthStates).where(lte(oauthStates.expiresAt, now));
  }
}
