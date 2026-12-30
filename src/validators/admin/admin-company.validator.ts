import { z } from 'zod';

export const listAdminCompaniesQuerySchema = z.object({
  tab: z.enum(['all', 'pending', 'verified', 'rejected']).optional().default('all'),
  search: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(100).optional().default(20),
});

export const adminCompanyIdParamsSchema = z.object({
  companyId: z.string().uuid('Invalid company id'),
});

export const updateAdminCompanyStatusBodySchema = z.object({
  blocked: z.boolean(),
});
