import { z } from 'zod';
import { VALIDATION_MESSAGES } from '../../constants/index.js';

export const CANDIDATE_NAME_MAX_LENGTH = 255;
export const CANDIDATE_HEADLINE_MAX_LENGTH = 120;
export const CANDIDATE_PHONE_MIN_LENGTH = 10;
export const CANDIDATE_PHONE_MAX_LENGTH = 10;
export const CANDIDATE_LOCATION_MAX_LENGTH = 120;
export const CANDIDATE_URL_MAX_LENGTH = 300;
export const CANDIDATE_ABOUT_MAX_LENGTH = 2000;

function isValidHttpUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function isValidPastIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }
  const [year, month, day] = value.split('-').map(Number);
  const parsed = new Date(year, month - 1, day);
  if (
    parsed.getFullYear() !== year ||
    parsed.getMonth() !== month - 1 ||
    parsed.getDate() !== day
  ) {
    return false;
  }
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return parsed.getTime() <= today.getTime();
}

const optionalNonEmptyNameSchema = z
  .string({ error: VALIDATION_MESSAGES.CANDIDATE_NAME_INVALID })
  .refine((value) => value.trim().length > 0, {
    message: VALIDATION_MESSAGES.CANDIDATE_NAME_INVALID,
  })
  .transform((value) => value.trim())
  .refine((value) => value.length <= CANDIDATE_NAME_MAX_LENGTH, {
    message: `Name must not exceed ${CANDIDATE_NAME_MAX_LENGTH} characters`,
  })
  .optional();

const optionalNullableString = (fieldLabel: string, maxLength: number) =>
  z
    .union([z.string(), z.null()])
    .optional()
    .transform((value, ctx): string | null | undefined => {
      if (value === undefined) return undefined;
      if (value === null || value === '') return null;

      if (value.trim().length === 0) {
        ctx.addIssue({
          code: 'custom',
          message: `${fieldLabel} cannot be whitespace only`,
        });
        return z.NEVER;
      }

      const trimmed = value.trim();
      if (trimmed.length > maxLength) {
        ctx.addIssue({
          code: 'custom',
          message: `${fieldLabel} must not exceed ${maxLength} characters`,
        });
        return z.NEVER;
      }

      return trimmed;
    });

const optionalPhoneSchema = z
  .union([z.string(), z.null()])
  .optional()
  .transform((value, ctx): string | null | undefined => {
    if (value === undefined) return undefined;
    if (value === null || value === '') return null;

    if (value.trim().length === 0) {
      ctx.addIssue({
        code: 'custom',
        message: 'Phone number cannot be whitespace only',
      });
      return z.NEVER;
    }

    const trimmed = value.trim();
    if (!/^\d+$/.test(trimmed)) {
      ctx.addIssue({
        code: 'custom',
        message: VALIDATION_MESSAGES.CANDIDATE_PHONE_INVALID,
      });
      return z.NEVER;
    }

    if (
      trimmed.length < CANDIDATE_PHONE_MIN_LENGTH ||
      trimmed.length > CANDIDATE_PHONE_MAX_LENGTH
    ) {
      ctx.addIssue({
        code: 'custom',
        message: 'Phone number must be exactly 10 digits',
      });
      return z.NEVER;
    }

    return trimmed;
  });

const optionalDateOfBirthSchema = z
  .union([z.string(), z.null()])
  .optional()
  .transform((value, ctx): string | null | undefined => {
    if (value === undefined) return undefined;
    if (value === null || value === '') return null;

    if (value.trim().length === 0) {
      ctx.addIssue({
        code: 'custom',
        message: 'Date of birth cannot be whitespace only',
      });
      return z.NEVER;
    }

    const trimmed = value.trim();
    if (!isValidPastIsoDate(trimmed)) {
      ctx.addIssue({
        code: 'custom',
        message: VALIDATION_MESSAGES.CANDIDATE_DOB_INVALID,
      });
      return z.NEVER;
    }

    return trimmed;
  });

const optionalUrlSchema = (fieldLabel: string) =>
  z
    .union([z.string(), z.null()])
    .optional()
    .transform((value, ctx): string | null | undefined => {
      if (value === undefined) return undefined;
      if (value === null || value === '') return null;

      if (value.trim().length === 0) {
        ctx.addIssue({
          code: 'custom',
          message: `${fieldLabel} cannot be whitespace only`,
        });
        return z.NEVER;
      }

      const trimmed = value.trim();
      if (trimmed.length > CANDIDATE_URL_MAX_LENGTH) {
        ctx.addIssue({
          code: 'custom',
          message: `${fieldLabel} must not exceed ${CANDIDATE_URL_MAX_LENGTH} characters`,
        });
        return z.NEVER;
      }

      if (!isValidHttpUrl(trimmed)) {
        ctx.addIssue({
          code: 'custom',
          message: VALIDATION_MESSAGES.CANDIDATE_URL_INVALID,
        });
        return z.NEVER;
      }

      return trimmed;
    });

export const createCandidateProfileBodySchema = z
  .object({
    name: optionalNonEmptyNameSchema,
    headline: optionalNullableString('Headline', CANDIDATE_HEADLINE_MAX_LENGTH),
    phone: optionalPhoneSchema,
    location: optionalNullableString('Location', CANDIDATE_LOCATION_MAX_LENGTH),
    dateOfBirth: optionalDateOfBirthSchema,
    portfolioUrl: optionalUrlSchema('Portfolio URL'),
    linkedinUrl: optionalUrlSchema('LinkedIn URL'),
    githubUrl: optionalUrlSchema('GitHub URL'),
    about: optionalNullableString('About me', CANDIDATE_ABOUT_MAX_LENGTH),
  })
  .strict();

export const updateCandidateProfileBodySchema = createCandidateProfileBodySchema
  .strict()
  .refine((payload) => Object.values(payload).some((value) => value !== undefined), {
    message: VALIDATION_MESSAGES.CANDIDATE_UPDATE_EMPTY,
  });
