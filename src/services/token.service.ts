import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import type { ITokenService, TokenPayload } from './interfaces/token.service.interface.js';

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
  payload: Omit<TokenPayload, 'iat' | 'exp'>,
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

function verifyHs256Jwt(
  token: string,
  secret: string,
  expectedType: TokenPayload['type'],
): TokenPayload | null {
  const parts = token.split('.');
  if (parts.length !== 3) {
    return null;
  }

  const [headerSegment, payloadSegment, signatureSegment] = parts;
  if (!headerSegment || !payloadSegment || !signatureSegment) {
    return null;
  }

  const signingInput = `${headerSegment}.${payloadSegment}`;
  const expectedSignature = createHmac('sha256', secret).update(signingInput).digest('base64url');
  const providedBuffer = Buffer.from(signatureSegment, 'utf8');
  const expectedBuffer = Buffer.from(expectedSignature, 'utf8');

  if (
    providedBuffer.length !== expectedBuffer.length ||
    !timingSafeEqual(providedBuffer, expectedBuffer)
  ) {
    return null;
  }

  try {
    const header = JSON.parse(Buffer.from(headerSegment, 'base64url').toString('utf8')) as {
      alg?: unknown;
      typ?: unknown;
    };
    if (header.alg !== 'HS256' || header.typ !== 'JWT') {
      return null;
    }

    const payload = JSON.parse(
      Buffer.from(payloadSegment, 'base64url').toString('utf8'),
    ) as Partial<TokenPayload>;

    if (
      typeof payload.sub !== 'string' ||
      typeof payload.email !== 'string' ||
      typeof payload.jti !== 'string' ||
      payload.type !== expectedType ||
      (payload.tokenVersion !== undefined && typeof payload.tokenVersion !== 'number') ||
      typeof payload.exp !== 'number'
    ) {
      return null;
    }

    const nowSeconds = Math.floor(Date.now() / 1000);
    if (payload.exp <= nowSeconds) {
      return null;
    }

    return payload as TokenPayload;
  } catch {
    return null;
  }
}

export class HmacTokenService implements ITokenService {
  constructor(private readonly config: TokenServiceConfig) {}

  public signAccessToken(
    userId: string,
    email: string,
    tokenVersion = 1,
    sessionId?: string,
  ): string {
    return signHs256Jwt(
      { sub: userId, email, type: 'access', tokenVersion, sessionId, jti: randomUUID() },
      this.config.accessSecret,
      this.config.accessTtlSeconds,
    );
  }

  public signRefreshToken(
    userId: string,
    email: string,
    tokenVersion = 1,
    scope?: 'admin',
  ): string {
    return signHs256Jwt(
      { sub: userId, email, type: 'refresh', tokenVersion, scope, jti: randomUUID() },
      this.config.refreshSecret,
      this.config.refreshTtlSeconds,
    );
  }

  public verifyAccessToken(token: string): TokenPayload | null {
    return verifyHs256Jwt(token, this.config.accessSecret, 'access');
  }

  public verifyRefreshToken(token: string): TokenPayload | null {
    return verifyHs256Jwt(token, this.config.refreshSecret, 'refresh');
  }

  public hashRefreshToken(token: string): string {
    return createHmac('sha256', this.config.refreshSecret).update(token).digest('hex');
  }

  public getRefreshTokenMaxAgeMs(): number {
    return this.config.refreshTtlSeconds * 1000;
  }
}
