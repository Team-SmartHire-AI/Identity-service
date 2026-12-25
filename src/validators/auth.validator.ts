import { z } from 'zod';
import { VALIDATION_MESSAGES } from '../constants/index.js';

const PASSWORD_STRENGTH_PATTERN = /^(?=.*[A-Za-z])(?=.*\d).{8,}$/;

export const registerBodySchema = z.object({
  fullName: z
    .string({ error: VALIDATION_MESSAGES.FULL_NAME_REQUIRED })
    .trim()
    .min(2, VALIDATION_MESSAGES.FULL_NAME_MIN)
    .max(255),
  email: z.string().trim().toLowerCase().email(VALIDATION_MESSAGES.EMAIL_INVALID).max(255),
  password: z
    .string({ error: VALIDATION_MESSAGES.PASSWORD_REQUIRED })
    .regex(PASSWORD_STRENGTH_PATTERN, VALIDATION_MESSAGES.PASSWORD_STRENGTH)
    .max(128),
  role: z.enum(['candidate']).optional().default('candidate'),
});

export const loginBodySchema = z.object({
  email: z.string().trim().toLowerCase().email(VALIDATION_MESSAGES.EMAIL_INVALID).max(255),
  password: z
    .string({ error: VALIDATION_MESSAGES.PASSWORD_REQUIRED })
    .regex(PASSWORD_STRENGTH_PATTERN, VALIDATION_MESSAGES.PASSWORD_STRENGTH)
    .max(128),
});
