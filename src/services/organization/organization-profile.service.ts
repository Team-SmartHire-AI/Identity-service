import { RESPONSE_MESSAGES } from '../../constants/index.ts';
import type {
  CreateOrganizationProfileRequestDto,
  OrganizationProfileDto,
  UpdateOrganizationProfileRequestDto,
} from '../../dtos/organization/organization-profile.dto.ts';
import { AppError } from '../../errors/app.error.ts';
import { OrganizationProfileMapper } from '../../mappers/organization-profile.mapper.ts';
import type { IOrganizationProfileRepository } from '../../repositories/interfaces/organization/organization-profile.repository.interface.ts';
import type { IOrganizationProfileService } from '../interfaces/organization/organization-profile.service.interface.ts';

export class OrganizationProfileService implements IOrganizationProfileService {
  constructor(private readonly organizationProfileRepository: IOrganizationProfileRepository) {}

  async getProfile(userId: string): Promise<OrganizationProfileDto | null> {
    const existing = await this.organizationProfileRepository.findByUserId(userId);
    return existing ? OrganizationProfileMapper.toDto(existing) : null;
  }

  async createProfile(
    userId: string,
    dto: CreateOrganizationProfileRequestDto,
  ): Promise<OrganizationProfileDto> {
    const existing = await this.organizationProfileRepository.findByUserId(userId);
    if (existing) {
      throw AppError.conflict(RESPONSE_MESSAGES.ORGANIZATION_PROFILE_ALREADY_EXISTS);
    }

    const created = await this.organizationProfileRepository.create({
      userId,
      name: dto.name,
      shortDescription: dto.shortDescription,
      about: dto.about,
      location: dto.location,
      industry: dto.industry,
      employeeCount: dto.employeeCount ?? null,
      websiteUrl: dto.websiteUrl ?? null,
      tags: dto.tags ?? [],
      logoUrl: dto.logoUrl ?? null,
      bannerUrl: dto.bannerUrl ?? null,
    });

    return OrganizationProfileMapper.toDto(created);
  }

  async updateProfile(
    userId: string,
    dto: UpdateOrganizationProfileRequestDto,
  ): Promise<OrganizationProfileDto> {
    const existing = await this.organizationProfileRepository.findByUserId(userId);
    if (!existing) {
      throw AppError.notFound(RESPONSE_MESSAGES.ORGANIZATION_PROFILE_NOT_FOUND);
    }

    const updated = await this.organizationProfileRepository.updateByUserId(userId, {
      ...(dto.name !== undefined ? { name: dto.name } : {}),
      ...(dto.shortDescription !== undefined ? { shortDescription: dto.shortDescription } : {}),
      ...(dto.about !== undefined ? { about: dto.about } : {}),
      ...(dto.location !== undefined ? { location: dto.location } : {}),
      ...(dto.industry !== undefined ? { industry: dto.industry } : {}),
      ...(dto.employeeCount !== undefined ? { employeeCount: dto.employeeCount } : {}),
      ...(dto.websiteUrl !== undefined ? { websiteUrl: dto.websiteUrl } : {}),
      ...(dto.tags !== undefined ? { tags: dto.tags } : {}),
      ...(dto.logoUrl !== undefined ? { logoUrl: dto.logoUrl } : {}),
      ...(dto.bannerUrl !== undefined ? { bannerUrl: dto.bannerUrl } : {}),
    });

    if (!updated) {
      throw AppError.notFound(RESPONSE_MESSAGES.ORGANIZATION_PROFILE_NOT_FOUND);
    }

    return OrganizationProfileMapper.toDto(updated);
  }
}
