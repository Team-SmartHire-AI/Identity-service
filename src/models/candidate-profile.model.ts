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
}

export type UpdateCandidateProfileInput = Partial<Omit<CreateCandidateProfileInput, 'userId'>>;
