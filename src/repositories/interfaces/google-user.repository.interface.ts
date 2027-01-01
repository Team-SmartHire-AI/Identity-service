import type { User } from '../../models/user.model';
import type { GoogleIdentity } from '../../services/interfaces/google-auth.interface';

export interface IGoogleUserRepository {
  findBySubject(sub: string): Promise<User | null>;
  createCandidate(identity: GoogleIdentity, passwordHash: string): Promise<User | null>;
}
