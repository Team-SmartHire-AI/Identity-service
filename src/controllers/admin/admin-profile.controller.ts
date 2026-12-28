import type { Request, Response } from 'express';
import { HTTP_STATUS, RESPONSE_MESSAGES } from '../../constants/index.js';
import type { UpdateAdminProfileRequestDto } from '../../dtos/admin/admin-profile.dto.js';
import type { AuthUserDto } from '../../dtos/auth.dto.js';
import { AppError } from '../../errors/app.error.js';
import type { IAdminProfileService } from '../../services/interfaces/admin/admin-profile.service.interface.js';
import { sendSuccess } from '../../utils/api-response.js';
import type { IAdminProfileController } from '../interfaces/admin/admin-profile.controller.interface.js';

function getAuthenticatedAdminId(res: Response): string {
  const admin = res.locals.admin as AuthUserDto | undefined;
  if (!admin?.id) {
    throw AppError.unauthorized(RESPONSE_MESSAGES.AUTHENTICATION_REQUIRED);
  }
  return admin.id;
}

export class AdminProfileController implements IAdminProfileController {
  constructor(private readonly adminProfileService: IAdminProfileService) {}

  public readonly getProfile = async (_req: Request, res: Response): Promise<void> => {
    const adminId = getAuthenticatedAdminId(res);
    const profile = await this.adminProfileService.getProfile(adminId);
    sendSuccess(res, HTTP_STATUS.OK, RESPONSE_MESSAGES.ADMIN_PROFILE_RETRIEVED, { profile });
  };

  public readonly updateProfile = async (req: Request, res: Response): Promise<void> => {
    const adminId = getAuthenticatedAdminId(res);
    const profile = await this.adminProfileService.updateProfile(
      adminId,
      req.body as UpdateAdminProfileRequestDto,
    );
    sendSuccess(res, HTTP_STATUS.OK, RESPONSE_MESSAGES.ADMIN_PROFILE_UPDATED, { profile });
  };
}
