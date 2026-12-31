import type { User } from '../../../models/user.model.js';

export type CandidateAccount = Pick<User, 'id' | 'name' | 'role' | 'status' | 'tokenVersion'>;

export interface ICandidateAccountRepository {
  findByUserId(userId: string): Promise<CandidateAccount | null>;
}
