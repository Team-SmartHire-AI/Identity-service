import type { AuthUserDto } from '../../dtos/auth.dto.js';

export interface ICandidateAuthorizationService {
  authorize(token: string): Promise<AuthUserDto>;
}
