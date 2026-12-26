export type UserStatus = 'ACTIVE' | 'UNVERIFIED' | 'SUSPENDED' | 'INVITED';

export type UserRole = 'CANDIDATE' | 'RECRUITER' | 'ADMIN';

export interface User {
  id: string;
  name: string;
  email: string;
  password: string;
  role: UserRole;
  status: UserStatus;
  tokenVersion: number;
  createdAt: Date;
  updatedAt: Date;
}

export interface CreateUserInput {
  name: string;
  email: string;
  password: string;
  role?: UserRole;
  status?: UserStatus;
  tokenVersion?: number;
}
