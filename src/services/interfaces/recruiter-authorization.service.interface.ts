import type { AuthUserDto } from '../../dtos/auth.dto.ts';

export interface IRecruiterAuthorizationService {
  authorize(token: string): Promise<AuthUserDto>;
}
