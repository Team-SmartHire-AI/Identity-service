import type {
  CreateRefreshTokenInput,
  RefreshTokenRecord,
} from '../../models/refresh-token.model.ts';
import type { IBaseRepository } from './base.repository.interface.ts';

export interface CreateLoginSessionInput {
  userId: string;
  expectedPasswordHash: string;
  expectedTokenVersion: number;
  tokenHash: string;
  expiresAt: Date;
  now: Date;
}

export interface RotateRefreshTokenInput {
  userId: string;
  expectedTokenVersion: number;
  currentTokenHash: string;
  nextTokenHash: string;
  nextExpiresAt: Date;
  now: Date;
}

export interface IRefreshTokenRepository extends IBaseRepository<RefreshTokenRecord, string> {
  createToken(input: CreateRefreshTokenInput): Promise<RefreshTokenRecord>;
  createLoginSession(input: CreateLoginSessionInput): Promise<RefreshTokenRecord | null>;
  findByTokenHash(tokenHash: string): Promise<RefreshTokenRecord | null>;
  revokeByTokenHash(
    tokenHash: string,
    revokedAt: Date,
    replacedByTokenHash?: string | null,
  ): Promise<boolean>;
  rotateToken(input: RotateRefreshTokenInput): Promise<RefreshTokenRecord | null>;
  revokeFamily(userId: string, tokenHash: string, now: Date): Promise<void>;
  revokeAllForUser(userId: string, revokedAt: Date): Promise<number>;
  deleteExpired(referenceDate: Date): Promise<number>;
}
