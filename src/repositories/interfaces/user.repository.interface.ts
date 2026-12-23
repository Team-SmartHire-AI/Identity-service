import type { CreateUserInput, User } from '../../models/user.model.js';
import type { IBaseRepository } from './base.repository.interface.js';

export interface IUserRepository extends IBaseRepository<User, string> {
  findByEmail(email: string): Promise<User | null>;
  createUser(input: CreateUserInput): Promise<User>;
  markEmailVerified(id: string): Promise<User | null>;
}
