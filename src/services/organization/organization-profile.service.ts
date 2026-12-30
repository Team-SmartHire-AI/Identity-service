import { RESPONSE_MESSAGES } from '../../constants/index.js';
import type { OrganizationProfileRecord } from '../../db/schema/organization-profiles.schema.js';
import type {
  CreateOrganizationProfileRequestDto,
  OrganizationProfileDto,
  UpdateOrganizationProfileRequestDto,
} from '../../dtos/organization/organization-profile.dto.js';
import { AppError } from '../../errors/app.error.js';
import type { IOrganizationProfileRepository } from '../../repositories/interfaces/organization/organization-profile.repository.interface.js';
import type { IOrganizationProfileService } from '../interfaces/organization/organization-profile.service.interface.js';

function toOrganizationProfileDto(record: OrganizationProfileRecord): OrganizationProfileDto {
  return {
    id: record.id,
    name: record.name,
    shortDescription: record.shortDescription,
    about: record.about,
    location: record.location,
    industry: record.industry,
    employeeCount: record.employeeCount ?? null,
    websiteUrl: record.websiteUrl ?? null,
    tags: Array.isArray(record.tags) ? record.tags : [],
    logoUrl: record.logoUrl ?? null,
    bannerUrl: record.bannerUrl ?? null,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
  };
}

export class OrganizationProfileService implements IOrganizationProfileService {
  constructor(private readonly organizationProfileRepository: IOrganizationProfileRepository) {}

  async getProfile(userId: string): Promise<OrganizationProfileDto | null> {
    const existing = await this.organizationProfileRepository.findByUserId(userId);
    return existing ? toOrganizationProfileDto(existing) : null;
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

    return toOrganizationProfileDto(created);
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

    return toOrganizationProfileDto(updated);
  }
}
