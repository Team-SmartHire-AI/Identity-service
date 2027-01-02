import { z } from 'zod';
import { RESPONSE_MESSAGES } from '../constants/index';
import { AppError } from '../errors/app.error';
import type { ICandidateAccountRepository } from '../repositories/interfaces/candidate/candidate-account.repository.interface';
import type {
  CandidateSummary,
  ICandidateAccountService,
} from './interfaces/candidate/candidate-account.service.interface';
import type { ITokenService } from './interfaces/token.service.interface';

export class CandidateAccountService implements ICandidateAccountService {
  constructor(
    private readonly tokens: Pick<ITokenService, 'verifyAccessToken'>,
    private readonly accounts: ICandidateAccountRepository,
  ) {}

  async getCurrent(token: string): Promise<CandidateSummary> {
    const claims = this.tokens.verifyAccessToken(token);
    if (
      !claims ||
      !z.uuid().safeParse(claims.sub).success ||
      !Number.isSafeInteger(claims.tokenVersion)
    ) {
      throw AppError.unauthorized(RESPONSE_MESSAGES.AUTHENTICATION_REQUIRED);
    }
    const account = await this.accounts.findByUserId(claims.sub);
    if (!account || account.tokenVersion !== claims.tokenVersion) {
      throw AppError.unauthorized(RESPONSE_MESSAGES.SESSION_EXPIRED);
    }
    if (account.role !== 'CANDIDATE' || account.status !== 'ACTIVE') {
      throw AppError.forbidden(RESPONSE_MESSAGES.CANDIDATE_REQUIRED);
    }
    const { id, name, role, status } = account;
    return { id, name, role, status };
  }
}
