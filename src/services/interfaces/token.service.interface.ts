export interface TokenPayload {
  sub: string;
  email: string;
  type: 'access' | 'refresh';
  tokenVersion?: number;
  sessionId?: string;
  scope?: 'admin';
  jti: string;
  iat?: number;
  exp?: number;
}

export interface ITokenService {
  signAccessToken(userId: string, email: string, tokenVersion?: number, sessionId?: string): string;
  signRefreshToken(userId: string, email: string, tokenVersion?: number, scope?: 'admin'): string;
  verifyAccessToken(token: string): TokenPayload | null;
  verifyRefreshToken(token: string): TokenPayload | null;
  hashRefreshToken(token: string): string;
  getRefreshTokenMaxAgeMs(): number;
}
