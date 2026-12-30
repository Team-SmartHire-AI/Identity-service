import type { UserStatus } from '../../models/user.model.js';

export type AdminCompanyStatus = 'pending' | 'flagged' | 'verified' | 'rejected';
export type AdminCompanyTab = 'all' | 'pending' | 'verified' | 'rejected';

export interface AdminCompanyDto {
  id: string;
  name: string;
  email: string;
  domain: string;
  accountStatus: UserStatus;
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

export interface AdminCompaniesListResponseDto {
  companies: AdminCompanyDto[];
  stats: AdminCompanyStatsDto;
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
}
