import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from 'jose';
import { z } from 'zod';
import type { GoogleConfig } from '../config/env.js';
import type { GoogleIdentity, IGoogleProvider } from './interfaces/google-auth.interface.js';

const claims = z.object({
  sub: z.string().min(1).max(255),
  email: z.email().max(255).toLowerCase(),
  email_verified: z.literal(true),
  name: z.string().trim().max(255).optional(),
});

export class GoogleProvider implements IGoogleProvider {
  constructor(
    private readonly config: GoogleConfig,
    private readonly keys: JWTVerifyGetKey = createRemoteJWKSet(
      new URL('https://www.googleapis.com/oauth2/v3/certs'),
    ),
    private readonly request = fetch,
  ) {}

  authorizationUrl(state: string, challenge: string, nonce: string) {
    const query = new URLSearchParams({
      client_id: this.config.clientId,
      redirect_uri: this.config.redirectUri,
      response_type: 'code',
      scope: 'openid email profile',
      state,
      nonce,
      code_challenge: challenge,
      code_challenge_method: 'S256',
    });
    return 'https://accounts.google.com/o/oauth2/v2/auth?' + query.toString();
  }

  async exchange(code: string, verifier: string, nonce: string): Promise<GoogleIdentity> {
    const { clientId, clientSecret, redirectUri } = this.config;
    const response = await this.request('https://oauth2.googleapis.com/token', {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(10000),
      body: new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: redirectUri,
        code,
        code_verifier: verifier,
        grant_type: 'authorization_code',
      }),
    });
    if (!response.ok) throw new Error('Google exchange failed');
    const { id_token } = z.object({ id_token: z.string() }).parse(await response.json());
    const { payload } = await jwtVerify(id_token, this.keys, {
      issuer: ['https://accounts.google.com', 'accounts.google.com'],
      audience: clientId,
      algorithms: ['RS256'],
      requiredClaims: ['exp', 'iat', 'sub'],
      maxTokenAge: '10m',
      clockTolerance: 5,
    });
    if (
      payload.nonce !== nonce ||
      payload.aud !== clientId ||
      (payload.azp !== undefined && payload.azp !== clientId)
    )
      throw new Error('Invalid Google claims');
    const { sub, email, name } = claims.parse(payload);
    return { sub, email, name };
  }
}
