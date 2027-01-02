import type { CandidateEducationRecord } from '../db/schema/candidate-educations.schema.js';
import type { CandidateExperienceRecord } from '../db/schema/candidate-experiences.schema.js';
import type { CandidateProfileRecord } from '../db/schema/candidate-profiles.schema.js';
import type {
  CandidateEducationDto,
  CandidateExperienceDto,
  CandidateProfileDto,
} from '../dtos/candidate/candidate-profile.dto.js';
import type {
  CandidateEducation,
  CandidateExperience,
  CandidateProfile,
} from '../models/candidate-profile.model.js';

export interface CandidateProfileUserInfo {
  name: string;
  email: string;
}

export class CandidateProfileMapper {
  public static toExperienceDomain(record: CandidateExperienceRecord): CandidateExperience {
    return {
      id: record.id,
      userId: record.userId,
      companyName: record.companyName,
      jobRole: record.jobRole,
      startDate: record.startDate,
      endDate: record.endDate ?? null,
      isCurrent: record.isCurrent,
      createdAt: record.createdAt,
      updatedAt: record.updatedAt,
    };
  }

  public static toExperienceDto(item: CandidateExperience): CandidateExperienceDto {
    return {
      id: item.id,
      companyName: item.companyName,
      jobRole: item.jobRole,
      startDate: item.startDate,
      endDate: item.endDate,
      isCurrent: item.isCurrent,
      createdAt: item.createdAt.toISOString(),
      updatedAt: item.updatedAt.toISOString(),
    };
  }

  public static toEducationDomain(record: CandidateEducationRecord): CandidateEducation {
    return {
      id: record.id,
      userId: record.userId,
      institute: record.institute,
      course: record.course,
      startDate: record.startDate,
      endDate: record.endDate ?? null,
      isCurrent: record.isCurrent,
      createdAt: record.createdAt,
      updatedAt: record.updatedAt,
    };
  }

  public static toEducationDto(item: CandidateEducation): CandidateEducationDto {
    return {
      id: item.id,
      institute: item.institute,
      course: item.course,
      startDate: item.startDate,
      endDate: item.endDate,
      isCurrent: item.isCurrent,
      createdAt: item.createdAt.toISOString(),
      updatedAt: item.updatedAt.toISOString(),
    };
  }

  public static toDomain(
    record: CandidateProfileRecord,
    user: CandidateProfileUserInfo,
    experiences: CandidateExperience[] = [],
    educations: CandidateEducation[] = [],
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
      skills: record.skills ?? [],
      experiences,
      educations,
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
      skills: profile.skills,
      experiences: profile.experiences.map((item) => this.toExperienceDto(item)),
      educations: profile.educations.map((item) => this.toEducationDto(item)),
      createdAt: profile.createdAt.toISOString(),
      updatedAt: profile.updatedAt.toISOString(),
    };
  }
}
