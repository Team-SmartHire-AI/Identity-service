import type { CandidateProfileRecord } from '../db/schema/candidate-profiles.schema.js';
import type { CandidateProfileDto } from '../dtos/candidate/candidate-profile.dto.js';
import type { CandidateProfile } from '../models/candidate-profile.model.js';

export interface CandidateProfileUserInfo {
  name: string;
  email: string;
}

export class CandidateProfileMapper {
  public static toDomain(
    record: CandidateProfileRecord,
    user: CandidateProfileUserInfo,
  ): CandidateProfile {
    return {
      id: record.id,
      userId: record.userId,
      name: user.name,
      email: user.email,
      headline: record.headline ?? null,
      phone: record.phone ?? null,
      location: record.location ?? null,
      dateOfBirth: record.dateOfBirth ?? null,
      portfolioUrl: record.portfolioUrl ?? null,
      linkedinUrl: record.linkedinUrl ?? null,
      githubUrl: record.githubUrl ?? null,
      about: record.about ?? null,
      createdAt: record.createdAt,
      updatedAt: record.updatedAt,
    };
  }

  public static toDto(profile: CandidateProfile): CandidateProfileDto {
    return {
      id: profile.id,
      name: profile.name,
      email: profile.email,
      headline: profile.headline,
      phone: profile.phone,
      location: profile.location,
      dateOfBirth: profile.dateOfBirth,
      portfolioUrl: profile.portfolioUrl,
      linkedinUrl: profile.linkedinUrl,
      githubUrl: profile.githubUrl,
      about: profile.about,
      createdAt: profile.createdAt.toISOString(),
      updatedAt: profile.updatedAt.toISOString(),
    };
  }
}
