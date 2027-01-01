import type { CreateUserInput, User } from '../../models/user.model';
import type { IBaseRepository } from './base.repository.interface';

export interface IUserRepository extends IBaseRepository<User, string> {
  findByEmail(email: string): Promise<User | null>;
  createUser(input: CreateUserInput): Promise<User>;
  markEmailVerified(userId: string): Promise<User | null>;
  updatePassword(userId: string, hashedPassword: string): Promise<User | null>;
}
