import type { CreateUserInput, User, UserRole } from '../../models/user.model';
import type { IBaseRepository } from './base.repository.interface';

export interface IUserRepository extends IBaseRepository<User, string> {
  findByEmail(email: string): Promise<User | null>;
  createUser(input: CreateUserInput): Promise<User>;
  updateUnverifiedRegistration(
    userId: string,
    data: { name: string; password: string; role: UserRole },
  ): Promise<User | null>;
  markEmailVerified(userId: string): Promise<User | null>;
  updatePassword(userId: string, hashedPassword: string): Promise<User | null>;
}
