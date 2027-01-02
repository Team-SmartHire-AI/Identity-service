export interface CandidateExperience {
  id: string;
  userId: string;
  companyName: string;
  jobRole: string;
  startDate: string;
  endDate: string | null;
  isCurrent: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface CreateCandidateExperienceInput {
  companyName: string;
  jobRole: string;
  startDate: string;
  endDate: string | null;
  isCurrent: boolean;
}

export type UpdateCandidateExperienceInput = CreateCandidateExperienceInput;

export interface CandidateEducation {
  id: string;
  userId: string;
  institute: string;
  course: string;
  startDate: string;
  endDate: string | null;
  isCurrent: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface CreateCandidateEducationInput {
  institute: string;
  course: string;
  startDate: string;
  endDate: string | null;
  isCurrent: boolean;
}

export type UpdateCandidateEducationInput = CreateCandidateEducationInput;

export interface CandidateProfile {
  id: string;
  userId: string;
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
  experiences: CandidateExperience[];
  educations: CandidateEducation[];
  createdAt: Date;
  updatedAt: Date;
}

export interface CreateCandidateProfileInput {
  userId: string;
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

export type UpdateCandidateProfileInput = Partial<Omit<CreateCandidateProfileInput, 'userId'>>;
