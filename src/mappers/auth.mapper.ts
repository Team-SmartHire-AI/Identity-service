import type { AuthUserDto } from '../dtos/auth.dto.js';
import type { User } from '../models/user.model.js';

export class AuthMapper {
  public static toUserDto(user: User): AuthUserDto {
    return {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      status: user.status,
    };
  }
}
