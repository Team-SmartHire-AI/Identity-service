import type { AuthLoginResult } from '../../dtos/auth.dto.js';

export interface GithubIdentity {
  githubId: string;
  email: string;
  name?: string;
}

export interface IGithubProvider {
  authorizationUrl(state: string): string;
  exchange(code: string): Promise<GithubIdentity>;
}

export interface IGithubAuthService {
  begin(): { cookie: string; url: string };
  complete(cookie: string, state: string, code: string): Promise<AuthLoginResult>;
}
