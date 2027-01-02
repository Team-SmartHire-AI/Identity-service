import { RESPONSE_MESSAGES } from '../../constants/index.js';
import type {
  CandidateProfileDto,
  CreateCandidateProfileRequestDto,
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
    });

    if (!updated) {
      throw AppError.notFound(RESPONSE_MESSAGES.CANDIDATE_PROFILE_NOT_FOUND);
    }

    return CandidateProfileMapper.toDto(updated);
  }
}
