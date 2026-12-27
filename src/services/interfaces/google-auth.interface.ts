import type { AuthLoginResult } from '../../dtos/auth.dto.js';

export interface GoogleIdentity {
  sub: string;
  email: string;
  name?: string;
}

export interface IGoogleProvider {
  authorizationUrl(state: string, challenge: string, nonce: string): string;
  exchange(code: string, verifier: string, nonce: string): Promise<GoogleIdentity>;
}

export interface IGoogleAuthService {
  begin(): { cookie: string; url: string };
  complete(cookie: string, state: string, code: string): Promise<AuthLoginResult>;
}
