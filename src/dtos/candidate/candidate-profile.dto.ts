export interface CandidateExperienceDto {
  id: string;
  companyName: string;
  jobRole: string;
  startDate: string;
  endDate: string | null;
  isCurrent: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface SaveCandidateExperienceRequestDto {
  companyName: string;
  jobRole: string;
  startDate: string;
  endDate: string | null;
  isCurrent: boolean;
}

export interface CandidateEducationDto {
  id: string;
  institute: string;
  course: string;
  startDate: string;
  endDate: string | null;
  isCurrent: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface SaveCandidateEducationRequestDto {
  institute: string;
  course: string;
  startDate: string;
  endDate: string | null;
  isCurrent: boolean;
}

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
  skills: string[];
  experiences: CandidateExperienceDto[];
  educations: CandidateEducationDto[];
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
  skills?: string[];
}

export type UpdateCandidateProfileRequestDto = Partial<CreateCandidateProfileRequestDto>;
