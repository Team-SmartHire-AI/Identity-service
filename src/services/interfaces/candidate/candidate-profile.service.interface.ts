import type {
  CandidateProfileDto,
  CreateCandidateProfileRequestDto,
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
}
