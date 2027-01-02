import type {
  CandidateEducation,
  CandidateExperience,
  CandidateProfile,
  CreateCandidateEducationInput,
  CreateCandidateExperienceInput,
  CreateCandidateProfileInput,
  UpdateCandidateEducationInput,
  UpdateCandidateExperienceInput,
  UpdateCandidateProfileInput,
} from '../../../models/candidate-profile.model.js';

export interface ICandidateProfileRepository {
  findByUserId(userId: string): Promise<CandidateProfile | null>;
  create(data: CreateCandidateProfileInput): Promise<CandidateProfile>;
  updateByUserId(
    userId: string,
    data: UpdateCandidateProfileInput,
  ): Promise<CandidateProfile | null>;
  createExperience(
    userId: string,
    data: CreateCandidateExperienceInput,
  ): Promise<CandidateExperience>;
  updateExperience(
    userId: string,
    experienceId: string,
    data: UpdateCandidateExperienceInput,
  ): Promise<CandidateExperience | null>;
  deleteExperience(userId: string, experienceId: string): Promise<boolean>;
  createEducation(
    userId: string,
    data: CreateCandidateEducationInput,
  ): Promise<CandidateEducation>;
  updateEducation(
    userId: string,
    educationId: string,
    data: UpdateCandidateEducationInput,
  ): Promise<CandidateEducation | null>;
  deleteEducation(userId: string, educationId: string): Promise<boolean>;
}
