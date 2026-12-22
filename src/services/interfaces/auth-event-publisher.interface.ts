import type { AuthUserDto } from '../../dtos/auth.dto.js';

export interface IAuthEventPublisher {
  publishUserRegistered(user: AuthUserDto): Promise<void>;
}
