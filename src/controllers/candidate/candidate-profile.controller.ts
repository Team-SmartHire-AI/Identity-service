import type { Request, Response } from 'express';
import { HTTP_STATUS, RESPONSE_MESSAGES } from '../../constants/index.js';
import type {
  CreateCandidateProfileRequestDto,
  UpdateCandidateProfileRequestDto,
} from '../../dtos/candidate/candidate-profile.dto.js';
import type { ICandidateProfileService } from '../../services/interfaces/candidate/candidate-profile.service.interface.js';
import { sendSuccess } from '../../utils/api-response.js';
import { getAuthenticatedUserId } from '../../utils/request.util.js';
import type { ICandidateProfileController } from '../interfaces/candidate/candidate-profile.controller.interface.js';

export class CandidateProfileController implements ICandidateProfileController {
  constructor(private readonly candidateProfileService: ICandidateProfileService) {}

  public readonly getProfile = async (_req: Request, res: Response): Promise<void> => {
    const candidateId = getAuthenticatedUserId(res, 'candidate');
    const profile = await this.candidateProfileService.getProfile(candidateId);
    sendSuccess(res, HTTP_STATUS.OK, RESPONSE_MESSAGES.CANDIDATE_PROFILE_RETRIEVED, { profile });
  };

  public readonly createProfile = async (req: Request, res: Response): Promise<void> => {
    const candidateId = getAuthenticatedUserId(res, 'candidate');
    const profile = await this.candidateProfileService.createProfile(
      candidateId,
      req.body as CreateCandidateProfileRequestDto,
    );
    sendSuccess(res, HTTP_STATUS.CREATED, RESPONSE_MESSAGES.CANDIDATE_PROFILE_CREATED, { profile });
  };

  public readonly updateProfile = async (req: Request, res: Response): Promise<void> => {
    const candidateId = getAuthenticatedUserId(res, 'candidate');
    const profile = await this.candidateProfileService.updateProfile(
      candidateId,
      req.body as UpdateCandidateProfileRequestDto,
    );
    sendSuccess(res, HTTP_STATUS.OK, RESPONSE_MESSAGES.CANDIDATE_PROFILE_UPDATED, { profile });
  };
}
