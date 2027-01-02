import type { User } from '../../../models/user.model';

export type CandidateAccount = Pick<User, 'id' | 'name' | 'role' | 'status' | 'tokenVersion'>;

export interface ICandidateAccountRepository {
  findByUserId(userId: string): Promise<CandidateAccount | null>;
}
