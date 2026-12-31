import type { AuthLoginResult } from '../../dtos/auth.dto.ts';

export interface GithubIdentity {
  githubId: string;
  email: string;
  name?: string;
}

export interface IGithubProvider {
  authorizationUrl(state: string, challenge: string): string;
  exchange(code: string, verifier: string): Promise<GithubIdentity>;
}

export interface IGithubAuthService {
  begin(): Promise<{ cookie: string; url: string }>;
  complete(cookie: string, state: string, code: string): Promise<AuthLoginResult>;
}
