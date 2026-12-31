export interface OrganizationProfile {
  id: string;
  userId: string;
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
  createdAt: Date;
  updatedAt: Date;
}

export interface CreateOrganizationProfileInput {
  userId: string;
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

export type UpdateOrganizationProfileInput = Partial<
  Omit<CreateOrganizationProfileInput, 'userId'>
>;
