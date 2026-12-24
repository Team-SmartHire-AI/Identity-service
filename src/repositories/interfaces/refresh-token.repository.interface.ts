import type {
  CreateRefreshTokenInput,
  RefreshTokenRecord,
} from '../../models/refresh-token.model.js';
import type { IBaseRepository } from './base.repository.interface.js';

export interface IRefreshTokenRepository extends IBaseRepository<RefreshTokenRecord, string> {
  createToken(input: CreateRefreshTokenInput): Promise<RefreshTokenRecord>;
  findByTokenHash(tokenHash: string): Promise<RefreshTokenRecord | null>;
  revokeByTokenHash(
    tokenHash: string,
    revokedAt: Date,
    replacedByTokenHash?: string | null,
  ): Promise<boolean>;
  revokeAllForUser(userId: string, revokedAt: Date): Promise<number>;
  deleteExpired(referenceDate: Date): Promise<number>;
}
