import type {
  CandidateEducationDto,
  CandidateExperienceDto,
  CandidateProfileDto,
  CreateCandidateProfileRequestDto,
  SaveCandidateEducationRequestDto,
  SaveCandidateExperienceRequestDto,
  UpdateCandidateProfileRequestDto,
} from '../../../dtos/candidate/candidate-profile.dto.js';

export interface ICandidateProfileService {
  getProfile(userId: string): Promise<CandidateProfileDto | null>;
  createProfile(
    userId: string,
    dto: CreateCandidateProfileRequestDto,
  ): Promise<CandidateProfileDto>;
  updateProfile(
    userId: string,
    dto: UpdateCandidateProfileRequestDto,
  ): Promise<CandidateProfileDto>;
  addExperience(
    userId: string,
    dto: SaveCandidateExperienceRequestDto,
  ): Promise<CandidateExperienceDto>;
  updateExperience(
    userId: string,
    experienceId: string,
    dto: SaveCandidateExperienceRequestDto,
  ): Promise<CandidateExperienceDto>;
  deleteExperience(userId: string, experienceId: string): Promise<void>;
  addEducation(
    userId: string,
    dto: SaveCandidateEducationRequestDto,
  ): Promise<CandidateEducationDto>;
  updateEducation(
    userId: string,
    educationId: string,
    dto: SaveCandidateEducationRequestDto,
  ): Promise<CandidateEducationDto>;
  deleteEducation(userId: string, educationId: string): Promise<void>;
}
