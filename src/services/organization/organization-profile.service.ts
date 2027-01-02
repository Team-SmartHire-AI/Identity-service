import { RESPONSE_MESSAGES } from '../../constants/index';
import type {
  CreateOrganizationProfileRequestDto,
  OrganizationProfileDto,
  UpdateOrganizationProfileRequestDto,
} from '../../dtos/organization/organization-profile.dto';
import { AppError } from '../../errors/app.error';
import { OrganizationProfileMapper } from '../../mappers/organization-profile.mapper';
import type { IOrganizationProfileRepository } from '../../repositories/interfaces/organization/organization-profile.repository.interface';
import type { IOrganizationTransactionManager } from '../../repositories/interfaces/organization/organization-rbac.repository.interface';
import type { IOrganizationProfileService } from '../interfaces/organization/organization-profile.service.interface';

export class OrganizationProfileService implements IOrganizationProfileService {
  constructor(
    private readonly organizationProfileRepository: IOrganizationProfileRepository,
    private readonly organizationTxManager?: IOrganizationTransactionManager,
  ) {}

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

    if (this.organizationTxManager) {
      await this.organizationTxManager.runInOrganizationTransaction(created.id, async (repos) => {
        const systemRoles = await repos.roleRepository.ensureSystemRoles(created.id, userId);
        await repos.membershipRepository.createOrActivate(created.id, userId, systemRoles.OWNER.id);
      });
    }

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
