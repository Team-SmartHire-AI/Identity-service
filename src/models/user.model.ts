export type UserStatus = 'ACTIVE' | 'UNVERIFIED' | 'SUSPENDED' | 'INVITED';

export interface User {
  id: string;
  name: string;
  email: string;
  password: string;
  status: UserStatus;
  createdAt: Date;
  updatedAt: Date;
}

export interface CreateUserInput {
  name: string;
  email: string;
  password: string;
  status?: UserStatus;
}
