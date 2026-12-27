import { z } from 'zod';
import type { GithubConfig } from '../config/env.js';
import type { GithubIdentity, IGithubProvider } from './interfaces/github-auth.interface.js';

const GITHUB_AUTHORIZE_URL = 'https://github.com/login/oauth/authorize';
const GITHUB_TOKEN_URL = 'https://github.com/login/oauth/access_token';
const GITHUB_USER_URL = 'https://api.github.com/user';
const GITHUB_USER_EMAILS_URL = 'https://api.github.com/user/emails';
const REQUEST_TIMEOUT_MS = 10_000;

const tokenResponseSchema = z.object({
  access_token: z.string().min(1),
});

const profileResponseSchema = z.object({
  id: z.union([z.number().int().positive(), z.string().min(1)]),
  login: z.string().trim().min(1).max(255),
  name: z.string().trim().max(255).nullable().optional(),
});

const emailsResponseSchema = z.array(
  z.object({
    email: z.email().max(255).toLowerCase(),
    primary: z.boolean(),
    verified: z.boolean(),
  }),
);

export class GithubProvider implements IGithubProvider {
  constructor(
    private readonly config: GithubConfig,
    private readonly request: typeof fetch = fetch,
  ) {}

  public authorizationUrl(state: string, challenge: string): string {
    const query = new URLSearchParams({
      client_id: this.config.clientId,
      redirect_uri: this.config.redirectUri,
      scope: 'read:user user:email',
      state,
      code_challenge: challenge,
      code_challenge_method: 'S256',
    });
    return `${GITHUB_AUTHORIZE_URL}?${query.toString()}`;
  }

  public async exchange(code: string, verifier: string): Promise<GithubIdentity> {
    const tokenRes = await this.request(GITHUB_TOKEN_URL, {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        client_id: this.config.clientId,
        client_secret: this.config.clientSecret,
        redirect_uri: this.config.redirectUri,
        code,
        code_verifier: verifier,
      }),
    });

    if (!tokenRes.ok) {
      throw new Error('GitHub token exchange failed');
    }

    const { access_token: accessToken } = tokenResponseSchema.parse(await tokenRes.json());

    const apiHeaders = {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${accessToken}`,
      'User-Agent': 'SmartHire-Identity-Service',
    };

    const [profileRes, emailsRes] = await Promise.all([
      this.request(GITHUB_USER_URL, {
        redirect: 'error',
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        headers: apiHeaders,
      }),
      this.request(GITHUB_USER_EMAILS_URL, {
        redirect: 'error',
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        headers: apiHeaders,
      }),
    ]);

    if (!profileRes.ok || !emailsRes.ok) {
      throw new Error('GitHub profile retrieval failed');
    }

    const profile = profileResponseSchema.parse(await profileRes.json());
    const emails = emailsResponseSchema.parse(await emailsRes.json());

    const primaryVerified = emails.find((entry) => entry.primary && entry.verified);
    const anyVerified = emails.find((entry) => entry.verified);
    const primaryEmail = emails.find((entry) => entry.primary);
    const selectedEmail =
      primaryVerified?.email ?? anyVerified?.email ?? primaryEmail?.email ?? emails[0]?.email;

    if (!selectedEmail) {
      throw new Error('GitHub email is required');
    }

    return {
      githubId: String(profile.id),
      email: selectedEmail,
      name: profile.name || profile.login,
    };
  }
}
