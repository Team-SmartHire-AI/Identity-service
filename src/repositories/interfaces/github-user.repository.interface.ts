import type { User } from '../../models/user.model';
import type { GithubIdentity } from '../../services/interfaces/github-auth.interface';

export interface IGithubUserRepository {
  findByGithubId(githubId: string): Promise<User | null>;
  createCandidate(identity: GithubIdentity, passwordHash: string): Promise<User | null>;
}
