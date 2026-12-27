import { and, eq, isNull, sql } from 'drizzle-orm';
import type { Database } from '../../db/index.js';
import { refreshTokens, users } from '../../db/schema/index.js';
import type { AdminPasswordRepository } from '../../services/admin-password.service.js';

export class DrizzleAdminPasswordRepository implements AdminPasswordRepository {
  constructor(private readonly db: Database) {}

  replaceActiveAdminPassword(email: string, hash: string) {
    return this.db.transaction(async (tx) => {
      const [admin] = await tx
        .update(users)
        .set({ password: hash, tokenVersion: sql`${users.tokenVersion} + 1` })
        .where(and(eq(users.email, email), eq(users.role, 'ADMIN'), eq(users.status, 'ACTIVE')))
        .returning({ id: users.id });
      if (!admin) return false;

      await tx
        .update(refreshTokens)
        .set({ revokedAt: new Date() })
        .where(and(eq(refreshTokens.userId, admin.id), isNull(refreshTokens.revokedAt)));
      return true;
    });
  }
}
