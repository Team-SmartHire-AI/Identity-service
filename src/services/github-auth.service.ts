import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { AppError } from '../errors/app.error.js';
import type { IGithubUserRepository } from '../repositories/interfaces/github-user.repository.interface.js';
import type { IGithubAuthService, IGithubProvider } from './interfaces/github-auth.interface.js';
import type { IPasswordHasher } from './interfaces/password-hasher.interface.js';
import type { ILoginSessionService } from './login-session.service.js';

export const GITHUB_FLOW_MS = 10 * 60 * 1000;
const random = () => randomBytes(32).toString('base64url');
const digest = (value: string) => createHash('sha256').update(value).digest('base64url');

export class GithubAuthService implements IGithubAuthService {
  private readonly activeStates = new Map<string, number>();

  constructor(
    private readonly provider: IGithubProvider,
    private readonly users: IGithubUserRepository,
    private readonly hasher: IPasswordHasher,
    private readonly sessions: ILoginSessionService,
  ) {}

  private cleanupExpiredStates(now: number): void {
    for (const [key, expiresAt] of this.activeStates.entries()) {
      if (expiresAt <= now) {
        this.activeStates.delete(key);
      }
    }
  }

  public begin(): { cookie: string; url: string } {
    const now = Date.now();
    this.cleanupExpiredStates(now);

    const secret = random();
    const cookie = `${now}.${secret}`;
    const state = digest(`github_state:${cookie}`);
    this.activeStates.set(state, now + GITHUB_FLOW_MS);

    return {
      cookie,
      url: this.provider.authorizationUrl(state),
    };
  }

  public async complete(cookie: string, state: string, code: string) {
    const [time] = cookie.split('.');
    const now = Date.now();
    const age = now - Number(time);

    if (
      !/^\d{13}\.[A-Za-z0-9_-]{43}$/.test(cookie) ||
      age < 0 ||
      age >= GITHUB_FLOW_MS ||
      !/^[A-Za-z0-9_-]{43}$/.test(state) ||
      !timingSafeEqual(Buffer.from(state), Buffer.from(digest(`github_state:${cookie}`)))
    ) {
      throw AppError.unauthorized();
    }

    // Server-enforced single-use replay prevention
    const expiresAt = this.activeStates.get(state);
    this.activeStates.delete(state);
    if (expiresAt === undefined || expiresAt <= now) {
      throw AppError.unauthorized();
    }

    const identity = await this.provider.exchange(code);
    let user = await this.users.findByGithubId(identity.githubId);

    if (!user) {
      // Preserve password-login invariants with an unknown, discarded random password.
      const passwordHash = await this.hasher.hash(random());
      user =
        (await this.users.createCandidate(identity, passwordHash)) ??
        (await this.users.findByGithubId(identity.githubId));
    }

    if (
      !user ||
      user.status !== 'ACTIVE' ||
      user.email !== identity.email ||
      user.role !== 'CANDIDATE'
    ) {
      throw AppError.unauthorized();
    }

    return this.sessions.create(user);
  }
}
