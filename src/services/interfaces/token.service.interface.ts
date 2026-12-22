export interface TokenPayload {
  sub: string;
  email: string;
  type: 'access' | 'refresh';
}

export interface ITokenService {
  signAccessToken(userId: string, email: string): string;
  signRefreshToken(userId: string, email: string): string;
  getRefreshTokenMaxAgeMs(): number;
}
