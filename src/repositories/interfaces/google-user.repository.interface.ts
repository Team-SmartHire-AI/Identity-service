import type { User } from '../../models/user.model.js';
import type { GoogleIdentity } from '../../services/interfaces/google-auth.interface.js';

export interface IGoogleUserRepository {
  findBySubject(sub: string): Promise<User | null>;
  createCandidate(identity: GoogleIdentity, passwordHash: string): Promise<User | null>;
}
