import { RESPONSE_MESSAGES } from '../../constants/index.js';
import type {
  CandidateEducationDto,
  CandidateExperienceDto,
  CandidateProfileDto,
  CreateCandidateProfileRequestDto,
  SaveCandidateEducationRequestDto,
  SaveCandidateExperienceRequestDto,
  UpdateCandidateProfileRequestDto,
} from '../../dtos/candidate/candidate-profile.dto.js';
import { AppError } from '../../errors/app.error.js';
import { CandidateProfileMapper } from '../../mappers/candidate-profile.mapper.js';
import type { ICandidateProfileRepository } from '../../repositories/interfaces/candidate/candidate-profile.repository.interface.js';
import type { ICandidateProfileService } from '../interfaces/candidate/candidate-profile.service.interface.js';

export class CandidateProfileService implements ICandidateProfileService {
  constructor(private readonly candidateProfileRepository: ICandidateProfileRepository) {}

  async getProfile(userId: string): Promise<CandidateProfileDto | null> {
    const existing = await this.candidateProfileRepository.findByUserId(userId);
    return existing ? CandidateProfileMapper.toDto(existing) : null;
  }

  async createProfile(
    userId: string,
    dto: CreateCandidateProfileRequestDto,
  ): Promise<CandidateProfileDto> {
    const existing = await this.candidateProfileRepository.findByUserId(userId);
    if (existing) {
      throw AppError.conflict(RESPONSE_MESSAGES.CANDIDATE_PROFILE_ALREADY_EXISTS);
    }

    const created = await this.candidateProfileRepository.create({
      userId,
      ...(dto.name !== undefined ? { name: dto.name } : {}),
      headline: dto.headline ?? null,
      phone: dto.phone ?? null,
      location: dto.location ?? null,
      dateOfBirth: dto.dateOfBirth ?? null,
      portfolioUrl: dto.portfolioUrl ?? null,
      linkedinUrl: dto.linkedinUrl ?? null,
      githubUrl: dto.githubUrl ?? null,
      about: dto.about ?? null,
      ...(dto.skills !== undefined ? { skills: dto.skills } : {}),
    });

    return CandidateProfileMapper.toDto(created);
  }

  async updateProfile(
    userId: string,
    dto: UpdateCandidateProfileRequestDto,
  ): Promise<CandidateProfileDto> {
    const existing = await this.candidateProfileRepository.findByUserId(userId);
    if (!existing) {
      throw AppError.notFound(RESPONSE_MESSAGES.CANDIDATE_PROFILE_NOT_FOUND);
    }

    const updated = await this.candidateProfileRepository.updateByUserId(userId, {
      ...(dto.name !== undefined ? { name: dto.name } : {}),
      ...(dto.headline !== undefined ? { headline: dto.headline } : {}),
      ...(dto.phone !== undefined ? { phone: dto.phone } : {}),
      ...(dto.location !== undefined ? { location: dto.location } : {}),
      ...(dto.dateOfBirth !== undefined ? { dateOfBirth: dto.dateOfBirth } : {}),
      ...(dto.portfolioUrl !== undefined ? { portfolioUrl: dto.portfolioUrl } : {}),
      ...(dto.linkedinUrl !== undefined ? { linkedinUrl: dto.linkedinUrl } : {}),
      ...(dto.githubUrl !== undefined ? { githubUrl: dto.githubUrl } : {}),
      ...(dto.about !== undefined ? { about: dto.about } : {}),
      ...(dto.skills !== undefined ? { skills: dto.skills } : {}),
    });

    if (!updated) {
      throw AppError.notFound(RESPONSE_MESSAGES.CANDIDATE_PROFILE_NOT_FOUND);
    }

    return CandidateProfileMapper.toDto(updated);
  }

  async addExperience(
    userId: string,
    dto: SaveCandidateExperienceRequestDto,
  ): Promise<CandidateExperienceDto> {
    const created = await this.candidateProfileRepository.createExperience(userId, dto);
    return CandidateProfileMapper.toExperienceDto(created);
  }

  async updateExperience(
    userId: string,
    experienceId: string,
    dto: SaveCandidateExperienceRequestDto,
  ): Promise<CandidateExperienceDto> {
    const updated = await this.candidateProfileRepository.updateExperience(
      userId,
      experienceId,
      dto,
    );
    if (!updated) {
      throw AppError.notFound(RESPONSE_MESSAGES.CANDIDATE_EXPERIENCE_NOT_FOUND);
    }
    return CandidateProfileMapper.toExperienceDto(updated);
  }

  async deleteExperience(userId: string, experienceId: string): Promise<void> {
    const deleted = await this.candidateProfileRepository.deleteExperience(userId, experienceId);
    if (!deleted) {
      throw AppError.notFound(RESPONSE_MESSAGES.CANDIDATE_EXPERIENCE_NOT_FOUND);
    }
  }

  async addEducation(
    userId: string,
    dto: SaveCandidateEducationRequestDto,
  ): Promise<CandidateEducationDto> {
    const created = await this.candidateProfileRepository.createEducation(userId, dto);
    return CandidateProfileMapper.toEducationDto(created);
  }

  async updateEducation(
    userId: string,
    educationId: string,
    dto: SaveCandidateEducationRequestDto,
  ): Promise<CandidateEducationDto> {
    const updated = await this.candidateProfileRepository.updateEducation(
      userId,
      educationId,
      dto,
    );
    if (!updated) {
      throw AppError.notFound(RESPONSE_MESSAGES.CANDIDATE_EDUCATION_NOT_FOUND);
    }
    return CandidateProfileMapper.toEducationDto(updated);
  }

  async deleteEducation(userId: string, educationId: string): Promise<void> {
    const deleted = await this.candidateProfileRepository.deleteEducation(userId, educationId);
    if (!deleted) {
      throw AppError.notFound(RESPONSE_MESSAGES.CANDIDATE_EDUCATION_NOT_FOUND);
    }
  }
}
