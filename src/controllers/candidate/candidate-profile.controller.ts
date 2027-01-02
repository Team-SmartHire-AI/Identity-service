import type { Request, Response } from 'express';
import { HTTP_STATUS, RESPONSE_MESSAGES } from '../../constants/index.js';
import type {
  CreateCandidateProfileRequestDto,
  SaveCandidateEducationRequestDto,
  SaveCandidateExperienceRequestDto,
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

  public readonly addExperience = async (req: Request, res: Response): Promise<void> => {
    const candidateId = getAuthenticatedUserId(res, 'candidate');
    const experience = await this.candidateProfileService.addExperience(
      candidateId,
      req.body as SaveCandidateExperienceRequestDto,
    );
    sendSuccess(res, HTTP_STATUS.CREATED, RESPONSE_MESSAGES.CANDIDATE_EXPERIENCE_CREATED, {
      experience,
    });
  };

  public readonly updateExperience = async (req: Request, res: Response): Promise<void> => {
    const candidateId = getAuthenticatedUserId(res, 'candidate');
    const experience = await this.candidateProfileService.updateExperience(
      candidateId,
      String(req.params['experienceId']),
      req.body as SaveCandidateExperienceRequestDto,
    );
    sendSuccess(res, HTTP_STATUS.OK, RESPONSE_MESSAGES.CANDIDATE_EXPERIENCE_UPDATED, {
      experience,
    });
  };

  public readonly deleteExperience = async (req: Request, res: Response): Promise<void> => {
    const candidateId = getAuthenticatedUserId(res, 'candidate');
    await this.candidateProfileService.deleteExperience(
      candidateId,
      String(req.params['experienceId']),
    );
    sendSuccess(res, HTTP_STATUS.OK, RESPONSE_MESSAGES.CANDIDATE_EXPERIENCE_DELETED, null);
  };

  public readonly addEducation = async (req: Request, res: Response): Promise<void> => {
    const candidateId = getAuthenticatedUserId(res, 'candidate');
    const education = await this.candidateProfileService.addEducation(
      candidateId,
      req.body as SaveCandidateEducationRequestDto,
    );
    sendSuccess(res, HTTP_STATUS.CREATED, RESPONSE_MESSAGES.CANDIDATE_EDUCATION_CREATED, {
      education,
    });
  };

  public readonly updateEducation = async (req: Request, res: Response): Promise<void> => {
    const candidateId = getAuthenticatedUserId(res, 'candidate');
    const education = await this.candidateProfileService.updateEducation(
      candidateId,
      String(req.params['educationId']),
      req.body as SaveCandidateEducationRequestDto,
    );
    sendSuccess(res, HTTP_STATUS.OK, RESPONSE_MESSAGES.CANDIDATE_EDUCATION_UPDATED, {
      education,
    });
  };

  public readonly deleteEducation = async (req: Request, res: Response): Promise<void> => {
    const candidateId = getAuthenticatedUserId(res, 'candidate');
    await this.candidateProfileService.deleteEducation(
      candidateId,
      String(req.params['educationId']),
    );
    sendSuccess(res, HTTP_STATUS.OK, RESPONSE_MESSAGES.CANDIDATE_EDUCATION_DELETED, null);
  };
}
