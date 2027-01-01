export interface CandidateProfileDto {
  id: string;
  name: string;
  email: string;
  headline: string | null;
  phone: string | null;
  location: string | null;
  dateOfBirth: string | null;
  portfolioUrl: string | null;
  linkedinUrl: string | null;
  githubUrl: string | null;
  about: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreateCandidateProfileRequestDto {
  name?: string;
  headline?: string | null;
  phone?: string | null;
  location?: string | null;
  dateOfBirth?: string | null;
  portfolioUrl?: string | null;
  linkedinUrl?: string | null;
  githubUrl?: string | null;
  about?: string | null;
}

export type UpdateCandidateProfileRequestDto = Partial<CreateCandidateProfileRequestDto>;
