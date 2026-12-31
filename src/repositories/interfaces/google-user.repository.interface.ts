import type { User } from '../../models/user.model.ts';
import type { GoogleIdentity } from '../../services/interfaces/google-auth.interface.ts';

export interface IGoogleUserRepository {
  findBySubject(sub: string): Promise<User | null>;
  createCandidate(identity: GoogleIdentity, passwordHash: string): Promise<User | null>;
}
