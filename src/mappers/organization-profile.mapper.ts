import type { OrganizationProfileRecord } from '../db/schema/organization-profiles.schema.ts';
import type { OrganizationProfileDto } from '../dtos/organization/organization-profile.dto.ts';
import type { OrganizationProfile } from '../models/organization-profile.model.ts';

export class OrganizationProfileMapper {
  public static toDomain(record: OrganizationProfileRecord): OrganizationProfile {
    return {
      id: record.id,
      userId: record.userId,
      name: record.name,
      shortDescription: record.shortDescription,
      about: record.about,
      location: record.location,
      industry: record.industry,
      employeeCount: record.employeeCount ?? null,
      websiteUrl: record.websiteUrl ?? null,
      tags: Array.isArray(record.tags) ? [...record.tags] : [],
      logoUrl: record.logoUrl ?? null,
      bannerUrl: record.bannerUrl ?? null,
      createdAt: record.createdAt,
      updatedAt: record.updatedAt,
    };
  }

  public static toDto(profile: OrganizationProfile): OrganizationProfileDto {
    return {
      id: profile.id,
      name: profile.name,
      shortDescription: profile.shortDescription,
      about: profile.about,
      location: profile.location,
      industry: profile.industry,
      employeeCount: profile.employeeCount,
      websiteUrl: profile.websiteUrl,
      tags: [...profile.tags],
      logoUrl: profile.logoUrl,
      bannerUrl: profile.bannerUrl,
      createdAt: profile.createdAt.toISOString(),
      updatedAt: profile.updatedAt.toISOString(),
    };
  }
}
