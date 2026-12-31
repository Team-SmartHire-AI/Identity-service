import type { AuthUserDto } from '../../dtos/auth.dto.js';

export interface IRecruiterAuthorizationService {
  authorize(token: string): Promise<AuthUserDto>;
}
