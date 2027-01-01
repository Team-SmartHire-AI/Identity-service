export interface OrganizationProfileDto {
  id: string;
  name: string;
  shortDescription: string;
  about: string;
  location: string;
  industry: string;
  employeeCount: number | null;
  websiteUrl: string | null;
  tags: string[];
  logoUrl: string | null;
  bannerUrl: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreateOrganizationProfileRequestDto {
  name: string;
  shortDescription: string;
  about: string;
  location: string;
  industry: string;
  employeeCount?: number | null;
  websiteUrl?: string | null;
  tags?: string[];
  logoUrl?: string | null;
  bannerUrl?: string | null;
}

export type UpdateOrganizationProfileRequestDto = Partial<CreateOrganizationProfileRequestDto>;
