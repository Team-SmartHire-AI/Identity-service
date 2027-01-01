import { and, eq } from 'drizzle-orm';
import { RESPONSE_MESSAGES } from '../../constants/index.js';
import type { Database } from '../../db/index.js';
import { users } from '../../db/schema/index.js';
import { AppError } from '../../errors/app.error.js';
import type { CreateUserInput, User } from '../../models/user.model.js';
import type { IUserRepository } from '../interfaces/user.repository.interface.js';

interface PostgresDriverError {
  code?: string;
  cause?: unknown;
}

function hasPostgresErrorCode(error: unknown, targetCode: string): boolean {
  let current: unknown = error;
  for (let depth = 0; depth < 5 && typeof current === 'object' && current !== null; depth += 1) {
    const candidate = current as PostgresDriverError;
    if (candidate.code === targetCode) {
      return true;
    }
    current = candidate.cause;
  }
  return false;
}

export class DrizzleUserRepository implements IUserRepository {
  constructor(private readonly db: Database) {}

  public async findAll(): Promise<User[]> {
    return this.db.select().from(users);
  }

  public async findById(id: string): Promise<User | null> {
    const [found] = await this.db.select().from(users).where(eq(users.id, id)).limit(1);
    return found ?? null;
  }

  public async findByEmail(email: string): Promise<User | null> {
    const normalized = email.trim().toLowerCase();
    const [found] = await this.db.select().from(users).where(eq(users.email, normalized)).limit(1);
    return found ?? null;
  }

  public async create(item: User): Promise<User> {
    return this.createUser({
      name: item.name,
      email: item.email,
      password: item.password,
      role: item.role,
      status: item.status,
    });
  }

  public async createUser(input: CreateUserInput): Promise<User> {
    const normalizedEmail = input.email.trim().toLowerCase();
    try {
      const [created] = await this.db
        .insert(users)
        .values({
          name: input.name,
          email: normalizedEmail,
          password: input.password,
          ...(input.role ? { role: input.role } : {}),
          ...(input.status ? { status: input.status } : {}),
        })
        .returning();

      if (!created) {
        throw new Error('PostgreSQL insert did not return a user record');
      }

      return created;
    } catch (error) {
      if (hasPostgresErrorCode(error, '23505')) {
        throw AppError.conflict(RESPONSE_MESSAGES.EMAIL_ALREADY_EXISTS);
      }
      throw error;
    }
  }

  public async update(id: string, data: Partial<User>): Promise<User | null> {
    const [updated] = await this.db.update(users).set(data).where(eq(users.id, id)).returning();
    return updated ?? null;
  }

  public async updateUnverifiedRegistration(
    userId: string,
    data: { name: string; password: string; role: User['role'] },
  ): Promise<User | null> {
    const [updated] = await this.db
      .update(users)
      .set({
        name: data.name,
        password: data.password,
        role: data.role,
      })
      .where(and(eq(users.id, userId), eq(users.status, 'UNVERIFIED')))
      .returning();
    return updated ?? null;
  }

  public async markEmailVerified(id: string): Promise<User | null> {
    const [updated] = await this.db
      .update(users)
      .set({ status: 'ACTIVE' })
      .where(and(eq(users.id, id), eq(users.status, 'UNVERIFIED')))
      .returning();
    return updated ?? null;
  }

  public async updatePassword(userId: string, hashedPassword: string): Promise<User | null> {
    return this.update(userId, { password: hashedPassword });
  }

  public async delete(id: string): Promise<boolean> {
    const deleted = await this.db.delete(users).where(eq(users.id, id)).returning({ id: users.id });
    return deleted.length > 0;
  }
}
