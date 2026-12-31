import { z } from 'zod';
import { VALIDATION_MESSAGES } from '../../constants/index.ts';

export const updateAdminProfileBodySchema = z
  .object({
    name: z
      .string({ error: VALIDATION_MESSAGES.ADMIN_NAME_REQUIRED })
      .trim()
      .min(2, VALIDATION_MESSAGES.ADMIN_NAME_MIN)
      .max(255),
  })
  .strict();
