import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { AppError } from '../errors/app.error.js';
import type { IGithubUserRepository } from '../repositories/interfaces/github-user.repository.interface.js';
import type { IOAuthStateRepository } from '../repositories/interfaces/oauth-state.repository.interface.js';
import type { IGithubAuthService, IGithubProvider } from './interfaces/github-auth.interface.js';
import type { IPasswordHasher } from './interfaces/password-hasher.interface.js';
import type { ILoginSessionService } from './login-session.service.js';

export const GITHUB_FLOW_MS = 10 * 60 * 1000;
const GITHUB_PROVIDER = 'github';
const random = () => randomBytes(32).toString('base64url');
const digest = (value: string) => createHash('sha256').update(value).digest('base64url');

export class GithubAuthService implements IGithubAuthService {
  constructor(
    private readonly provider: IGithubProvider,
    private readonly users: IGithubUserRepository,
    private readonly hasher: IPasswordHasher,
    private readonly sessions: Pick<ILoginSessionService, 'create'>,
    private readonly states: IOAuthStateRepository,
  ) {}

  public async begin(): Promise<{ cookie: string; url: string }> {
    const now = Date.now();
    await this.states.deleteExpired(new Date(now));

    const verifier = random();
    const cookie = `${now}.${verifier}`;
    const state = digest(`github_state:${cookie}`);
    const challenge = digest(verifier);

    await this.states.create({
      provider: GITHUB_PROVIDER,
      stateHash: digest(state),
      expiresAt: new Date(now + GITHUB_FLOW_MS),
    });

    return {
      cookie,
      url: this.provider.authorizationUrl(state, challenge),
    };
  }

  public async complete(cookie: string, state: string, code: string) {
    const [time, verifier] = cookie.split('.');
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

    // Shared atomic single-use replay prevention
    const consumed = await this.states.consumeIfValid(
      GITHUB_PROVIDER,
      digest(state),
      new Date(now),
    );
    if (!consumed) {
      throw AppError.unauthorized();
    }

    const identity = await this.provider.exchange(code, verifier);
    let user = await this.users.findByGithubId(identity.githubId);

    if (!user) {
      // Preserve password-login invariants with an unknown, discarded random password.
      const passwordHash = await this.hasher.hash(random());
      user =
        (await this.users.createCandidate(identity, passwordHash)) ??
        (await this.users.findByGithubId(identity.githubId));
    }

    if (!user || user.status !== 'ACTIVE' || user.role !== 'CANDIDATE') {
      throw AppError.unauthorized();
    }

    return this.sessions.create(user);
  }
}
