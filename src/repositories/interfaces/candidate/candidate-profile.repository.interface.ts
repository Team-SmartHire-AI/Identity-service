import type {
  CandidateProfile,
  CreateCandidateProfileInput,
  UpdateCandidateProfileInput,
} from '../../../models/candidate-profile.model.js';

export interface ICandidateProfileRepository {
  findByUserId(userId: string): Promise<CandidateProfile | null>;
  create(data: CreateCandidateProfileInput): Promise<CandidateProfile>;
  updateByUserId(
    userId: string,
    data: UpdateCandidateProfileInput,
  ): Promise<CandidateProfile | null>;
}
