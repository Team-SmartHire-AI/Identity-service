import type {
  CreatePasswordResetTokenInput,
  PasswordResetTokenRecord,
} from '../../models/password-reset-token.model.js';
import type { IBaseRepository } from './base.repository.interface.js';

export interface IPasswordResetTokenRepository extends IBaseRepository<
  PasswordResetTokenRecord,
  string
> {
  findLatestByUserId(userId: string): Promise<PasswordResetTokenRecord | null>;
  findActiveByTokenHash(
    tokenHash: string,
    referenceDate: Date,
  ): Promise<PasswordResetTokenRecord | null>;
  replaceUserToken(input: CreatePasswordResetTokenInput): Promise<PasswordResetTokenRecord>;
  consumeTokenIfValid(tokenId: string, consumedAt: Date): Promise<boolean>;
  deleteExpired(referenceDate: Date): Promise<number>;
}
