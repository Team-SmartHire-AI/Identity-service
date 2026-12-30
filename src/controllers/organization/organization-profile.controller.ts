import type { Request, Response } from 'express';
import { HTTP_STATUS, RESPONSE_MESSAGES } from '../../constants/index.js';
import type { AuthUserDto } from '../../dtos/auth.dto.js';
import type {
  CreateOrganizationProfileRequestDto,
  UpdateOrganizationProfileRequestDto,
} from '../../dtos/organization/organization-profile.dto.js';
import { AppError } from '../../errors/app.error.js';
import type { IOrganizationProfileService } from '../../services/interfaces/organization/organization-profile.service.interface.js';
import { sendSuccess } from '../../utils/api-response.js';
import type { IOrganizationProfileController } from '../interfaces/organization/organization-profile.controller.interface.js';

function getAuthenticatedRecruiterId(res: Response): string {
  const recruiter = res.locals.recruiter as AuthUserDto | undefined;
  if (!recruiter?.id) {
    throw AppError.unauthorized(RESPONSE_MESSAGES.AUTHENTICATION_REQUIRED);
  }
  return recruiter.id;
}

export class OrganizationProfileController implements IOrganizationProfileController {
  constructor(private readonly organizationProfileService: IOrganizationProfileService) {}

  public readonly getProfile = async (_req: Request, res: Response): Promise<void> => {
    const recruiterId = getAuthenticatedRecruiterId(res);
    const profile = await this.organizationProfileService.getProfile(recruiterId);
    sendSuccess(res, HTTP_STATUS.OK, RESPONSE_MESSAGES.ORGANIZATION_PROFILE_RETRIEVED, { profile });
  };

  public readonly createProfile = async (req: Request, res: Response): Promise<void> => {
    const recruiterId = getAuthenticatedRecruiterId(res);
    const profile = await this.organizationProfileService.createProfile(
      recruiterId,
      req.body as CreateOrganizationProfileRequestDto,
    );
    sendSuccess(res, HTTP_STATUS.CREATED, RESPONSE_MESSAGES.ORGANIZATION_PROFILE_CREATED, {
      profile,
    });
  };

  public readonly updateProfile = async (req: Request, res: Response): Promise<void> => {
    const recruiterId = getAuthenticatedRecruiterId(res);
    const profile = await this.organizationProfileService.updateProfile(
      recruiterId,
      req.body as UpdateOrganizationProfileRequestDto,
    );
    sendSuccess(res, HTTP_STATUS.OK, RESPONSE_MESSAGES.ORGANIZATION_PROFILE_UPDATED, { profile });
  };
}
