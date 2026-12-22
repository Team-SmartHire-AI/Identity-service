import { createHmac } from 'node:crypto';
import type { ITokenService } from './interfaces/token.service.interface.js';

export interface TokenServiceConfig {
  accessSecret: string;
  refreshSecret: string;
  accessTtlSeconds: number;
  refreshTtlSeconds: number;
}

function encodeBase64Url(value: string): string {
  return Buffer.from(value, 'utf8').toString('base64url');
}

function signHs256Jwt(
  payload: Record<string, unknown>,
  secret: string,
  ttlSeconds: number,
): string {
  const nowSeconds = Math.floor(Date.now() / 1000);
  const header = encodeBase64Url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const body = encodeBase64Url(
    JSON.stringify({
      ...payload,
      iat: nowSeconds,
      exp: nowSeconds + ttlSeconds,
    }),
  );
  const signingInput = `${header}.${body}`;
  const signature = createHmac('sha256', secret).update(signingInput).digest('base64url');
  return `${signingInput}.${signature}`;
}

export class HmacTokenService implements ITokenService {
  constructor(private readonly config: TokenServiceConfig) {}

  public signAccessToken(userId: string, email: string): string {
    return signHs256Jwt(
      { sub: userId, email, type: 'access' },
      this.config.accessSecret,
      this.config.accessTtlSeconds,
    );
  }

  public signRefreshToken(userId: string, email: string): string {
    return signHs256Jwt(
      { sub: userId, email, type: 'refresh' },
      this.config.refreshSecret,
      this.config.refreshTtlSeconds,
    );
  }

  public getRefreshTokenMaxAgeMs(): number {
    return this.config.refreshTtlSeconds * 1000;
  }
}
