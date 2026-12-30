import { and, desc, eq } from 'drizzle-orm';
import type { Database } from '../../../db/index.js';
import { users } from '../../../db/schema/index.js';
import type { User, UserStatus } from '../../../models/user.model.js';
import type { IAdminCompanyRepository } from '../../interfaces/admin/admin-company.repository.interface.js';

export class DrizzleAdminCompanyRepository implements IAdminCompanyRepository {
  constructor(private readonly db: Database) {}

  public async findAllRecruiters(): Promise<User[]> {
    return this.db
      .select()
      .from(users)
      .where(eq(users.role, 'RECRUITER'))
      .orderBy(desc(users.createdAt), desc(users.id));
  }

  public async findRecruiterById(companyId: string): Promise<User | null> {
    const [found] = await this.db
      .select()
      .from(users)
      .where(and(eq(users.id, companyId), eq(users.role, 'RECRUITER')))
      .limit(1);
    return found ?? null;
  }

  public async updateRecruiterStatus(
    companyId: string,
    status: UserStatus,
  ): Promise<User | null> {
    const [updated] = await this.db
      .update(users)
      .set({ status })
      .where(and(eq(users.id, companyId), eq(users.role, 'RECRUITER')))
      .returning();
    return updated ?? null;
  }

  public async deleteRecruiterById(companyId: string): Promise<boolean> {
    const deleted = await this.db
      .delete(users)
      .where(and(eq(users.id, companyId), eq(users.role, 'RECRUITER')))
      .returning({ id: users.id });
    return deleted.length > 0;
  }
}
