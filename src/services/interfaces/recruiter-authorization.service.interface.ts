import type { AuthUserDto } from '../../dtos/auth.dto';

export interface IRecruiterAuthorizationService {
  authorize(token: string): Promise<AuthUserDto>;
}
