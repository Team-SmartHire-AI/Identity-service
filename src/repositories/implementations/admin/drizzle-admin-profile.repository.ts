import { and, eq } from 'drizzle-orm';
import type { Database } from '../../../db/index.js';
import { users } from '../../../db/schema/index.js';
import type { User } from '../../../models/user.model.js';
import type { IAdminProfileRepository } from '../../interfaces/admin/admin-profile.repository.interface.js';

export class DrizzleAdminProfileRepository implements IAdminProfileRepository {
  constructor(private readonly db: Database) {}

  public async findAdminById(adminId: string): Promise<User | null> {
    const [admin] = await this.db
      .select()
      .from(users)
      .where(and(eq(users.id, adminId), eq(users.role, 'ADMIN')))
      .limit(1);
    return admin ?? null;
  }

  public async updateAdminName(adminId: string, name: string): Promise<User | null> {
    const [updated] = await this.db
      .update(users)
      .set({ name })
      .where(and(eq(users.id, adminId), eq(users.role, 'ADMIN'), eq(users.status, 'ACTIVE')))
      .returning();
    return updated ?? null;
  }
}
