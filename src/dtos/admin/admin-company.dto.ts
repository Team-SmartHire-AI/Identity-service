import type { UserStatus } from '../../models/user.model.js';

export type AdminCompanyStatus = 'pending' | 'flagged' | 'verified' | 'rejected';
export type AdminCompanyTab = 'all' | 'pending' | 'verified' | 'rejected';

export interface AdminCompanyOwnerDto {
  id: string;
  name: string;
  email: string;
}

export interface AdminCompanyDto {
  id: string;
  organizationId: string | null;
  name: string;
  email: string;
  domain: string;
  website: string | null;
  description: string | null;
  shortDescription: string | null;
  location: string | null;
  industry: string | null;
  employeeCount: number | null;
  tags: string[];
  logoUrl: string | null;
  bannerUrl: string | null;
  owner: AdminCompanyOwnerDto;
  accountStatus: UserStatus;
  organizationStatus: string | null;
  status: AdminCompanyStatus;
  createdAt: Date;
  updatedAt: Date;
}

export interface AdminCompanyStatsDto {
  total: number;
  verified: number;
  pending: number;
  rejected: number;
  flagged: number;
}

export interface AdminCompaniesPaginationDto {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface AdminCompaniesListResponseDto {
  companies: AdminCompanyDto[];
  stats: AdminCompanyStatsDto;
  pagination: AdminCompaniesPaginationDto;
}

export interface AdminCompanyDetailResponseDto {
  company: AdminCompanyDto;
}

export interface UpdateAdminCompanyStatusDto {
  blocked: boolean;
}

export interface ListAdminCompaniesQueryDto {
  tab?: AdminCompanyTab;
  search?: string;
  page?: number;
  limit?: number;
}
