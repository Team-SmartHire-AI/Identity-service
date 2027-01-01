import { randomUUID } from 'node:crypto';
import { RESPONSE_MESSAGES } from '../../src/constants/index.js';
import { AppError } from '../../src/errors/app.error.js';
import type { CreateUserInput, User } from '../../src/models/user.model.js';
import type { IUserRepository } from '../../src/repositories/interfaces/user.repository.interface.js';
import { BaseInMemoryRepository } from './base-in-memory.repository.js';

export class InMemoryUserRepository
  extends BaseInMemoryRepository<User, string>
  implements IUserRepository
{
  private readonly userLocks = new Map<string, Promise<void>>();

  constructor(initialData: readonly User[] = []) {
    super(initialData);
  }

  protected override clone(item: User): User {
    return {
      ...item,
      createdAt: new Date(item.createdAt),
      updatedAt: new Date(item.updatedAt),
    };
  }

  public async runWithUserLock<T>(userId: string, operation: () => Promise<T> | T): Promise<T> {
    const previous = this.userLocks.get(userId) ?? Promise.resolve();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const tail = previous.then(() => gate);
    this.userLocks.set(userId, tail);

    await previous;
    try {
      return await operation();
    } finally {
      release();
      if (this.userLocks.get(userId) === tail) {
        this.userLocks.delete(userId);
      }
    }
  }

  public async findByEmail(email: string): Promise<User | null> {
    const normalized = email.trim().toLowerCase();
    const allUsers = await this.findAll();
    return allUsers.find((user) => user.email.toLowerCase() === normalized) ?? null;
  }

  public async createUser(input: CreateUserInput): Promise<User> {
    const normalizedEmail = input.email.trim().toLowerCase();
    const existing = await this.findByEmail(normalizedEmail);
    if (existing) {
      throw AppError.conflict(RESPONSE_MESSAGES.EMAIL_ALREADY_EXISTS);
    }

    const now = new Date();
    const user: User = {
      id: randomUUID(),
      name: input.name,
      email: normalizedEmail,
      password: input.password,
      role: input.role ?? 'CANDIDATE',
      status: input.status ?? 'UNVERIFIED',
      tokenVersion: input.tokenVersion ?? 1,
      createdAt: now,
      updatedAt: now,
    };

    return this.create(user);
  }

  public async updateUnverifiedRegistration(
    userId: string,
    data: { name: string; password: string; role: User['role'] },
  ): Promise<User | null> {
    const existing = await this.findById(userId);
    if (!existing || existing.status !== 'UNVERIFIED') {
      return null;
    }
    return this.update(userId, {
      name: data.name,
      password: data.password,
      role: data.role,
      updatedAt: new Date(),
    });
  }

  public async markEmailVerified(userId: string): Promise<User | null> {
    const existing = await this.findById(userId);
    if (!existing || existing.status !== 'UNVERIFIED') {
      return null;
    }
    return this.update(userId, { status: 'ACTIVE', updatedAt: new Date() });
  }

  public async updatePassword(userId: string, hashedPassword: string): Promise<User | null> {
    const existing = await this.findById(userId);
    if (!existing) {
      return null;
    }
    return this.update(userId, {
      password: hashedPassword,
      tokenVersion: existing.tokenVersion + 1,
      updatedAt: new Date(),
    });
  }
}
