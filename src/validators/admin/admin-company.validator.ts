import { z } from 'zod';

export const listAdminCompaniesQuerySchema = z.object({
  tab: z.enum(['all', 'pending', 'verified', 'rejected']).optional(),
  search: z.string().trim().max(100).optional(),
});

export const adminCompanyIdParamsSchema = z.object({
  companyId: z.string().uuid('Invalid company id'),
});

export const updateAdminCompanyStatusBodySchema = z.object({
  blocked: z.boolean(),
});
