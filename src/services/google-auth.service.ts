import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { AppError } from '../errors/app.error.js';
import type { IGoogleUserRepository } from '../repositories/interfaces/google-user.repository.interface.js';
import type { IGoogleAuthService, IGoogleProvider } from './interfaces/google-auth.interface.js';
import type { IPasswordHasher } from './interfaces/password-hasher.interface.js';
import type { ILoginSessionService } from './login-session.service.js';

export const GOOGLE_FLOW_MS = 10 * 60 * 1000;
const random = () => randomBytes(32).toString('base64url');
const digest = (value: string) => createHash('sha256').update(value).digest('base64url');

export class GoogleAuthService implements IGoogleAuthService {
  constructor(
    private readonly provider: IGoogleProvider,
    private readonly users: IGoogleUserRepository,
    private readonly hasher: IPasswordHasher,
    private readonly sessions: Pick<ILoginSessionService, 'create'>,
  ) {}

  begin() {
    const verifier = random();
    const cookie = Date.now() + '.' + verifier;
    const url = this.provider.authorizationUrl(
      digest('state:' + cookie),
      digest(verifier),
      digest('nonce:' + cookie),
    );
    return { cookie, url };
  }

  async complete(cookie: string, state: string, code: string) {
    const [time, verifier] = cookie.split('.');
    const age = Date.now() - Number(time);
    if (
      !/^\d{13}\.[A-Za-z0-9_-]{43}$/.test(cookie) ||
      age < 0 ||
      age >= GOOGLE_FLOW_MS ||
      !/^[A-Za-z0-9_-]{43}$/.test(state) ||
      !timingSafeEqual(Buffer.from(state), Buffer.from(digest('state:' + cookie)))
    )
      throw AppError.unauthorized();

    const identity = await this.provider.exchange(code, verifier, digest('nonce:' + cookie));
    let user = await this.users.findBySubject(identity.sub);
    if (!user) {
      // Preserve password-login invariants with an unknown, discarded random password.
      const passwordHash = await this.hasher.hash(random());
      user =
        (await this.users.createCandidate(identity, passwordHash)) ??
        (await this.users.findBySubject(identity.sub));
    }
    if (
      !user ||
      user.status !== 'ACTIVE' ||
      user.email !== identity.email ||
      user.role !== 'CANDIDATE'
    )
      throw AppError.unauthorized();
    return this.sessions.create(user);
  }
}
