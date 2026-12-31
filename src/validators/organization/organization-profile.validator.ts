import sanitizeHtml from 'sanitize-html';
import { z } from 'zod';
import { VALIDATION_MESSAGES } from '../../constants/index.js';

export const MAX_ORGANIZATION_EMPLOYEE_COUNT = 10_000_000;

const ALLOWED_ABOUT_TAGS = [
  'p',
  'br',
  'strong',
  'b',
  'em',
  'i',
  'u',
  's',
  'strike',
  'h1',
  'h2',
  'h3',
  'ul',
  'ol',
  'li',
  'small',
  'span',
];

function sanitizeAboutHtml(html: string): string {
  return sanitizeHtml(html, {
    allowedTags: ALLOWED_ABOUT_TAGS,
    allowedAttributes: {},
    allowedClasses: {
      small: ['ql-small-text'],
    },
  }).trim();
}

function isRichTextEmpty(html: string): boolean {
  const plainText = html
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .trim();
  return plainText.length === 0;
}

function isValidHttpUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

const requiredTrimmedString = (message: string, maxLength: number) =>
  z
    .string({ error: message })
    .refine((value) => value.trim().length > 0, { message })
    .transform((value) => value.trim())
    .refine((value) => value.length <= maxLength, {
      message: `Must not exceed ${maxLength} characters`,
    });

const aboutHtmlSchema = z
  .string({ error: VALIDATION_MESSAGES.ORG_ABOUT_REQUIRED })
  .transform((value) => sanitizeAboutHtml(value))
  .refine((value) => !isRichTextEmpty(value), {
    message: VALIDATION_MESSAGES.ORG_ABOUT_REQUIRED,
  });

const optionalEmployeeCountSchema = z
  .union([z.number(), z.string(), z.null()])
  .optional()
  .transform((value, ctx): number | null | undefined => {
    if (value === undefined) return undefined;
    if (value === null || value === '') return null;

    if (typeof value === 'string') {
      if (value.trim().length === 0) {
        ctx.addIssue({
          code: 'custom',
          message: VALIDATION_MESSAGES.ORG_EMPLOYEE_COUNT_INVALID,
        });
        return z.NEVER;
      }
      if (!/^\d+$/.test(value.trim())) {
        ctx.addIssue({
          code: 'custom',
          message: VALIDATION_MESSAGES.ORG_EMPLOYEE_COUNT_INVALID,
        });
        return z.NEVER;
      }
      const parsed = Number(value.trim());
      if (!Number.isSafeInteger(parsed) || parsed <= 0) {
        ctx.addIssue({
          code: 'custom',
          message: VALIDATION_MESSAGES.ORG_EMPLOYEE_COUNT_INVALID,
        });
        return z.NEVER;
      }
      if (parsed > MAX_ORGANIZATION_EMPLOYEE_COUNT) {
        ctx.addIssue({
          code: 'custom',
          message: VALIDATION_MESSAGES.ORG_EMPLOYEE_COUNT_MAX,
        });
        return z.NEVER;
      }
      return parsed;
    }

    if (!Number.isSafeInteger(value) || value <= 0) {
      ctx.addIssue({
        code: 'custom',
        message: VALIDATION_MESSAGES.ORG_EMPLOYEE_COUNT_INVALID,
      });
      return z.NEVER;
    }

    if (value > MAX_ORGANIZATION_EMPLOYEE_COUNT) {
      ctx.addIssue({
        code: 'custom',
        message: VALIDATION_MESSAGES.ORG_EMPLOYEE_COUNT_MAX,
      });
      return z.NEVER;
    }

    return value;
  });

const optionalWebsiteUrlSchema = z
  .union([z.string(), z.null()])
  .optional()
  .transform((value, ctx): string | null | undefined => {
    if (value === undefined) return undefined;
    if (value === null || value === '') return null;

    if (value.trim().length === 0) {
      ctx.addIssue({
        code: 'custom',
        message: VALIDATION_MESSAGES.ORG_WEBSITE_INVALID,
      });
      return z.NEVER;
    }

    const trimmed = value.trim();
    if (trimmed.length > 500 || !isValidHttpUrl(trimmed)) {
      ctx.addIssue({
        code: 'custom',
        message: VALIDATION_MESSAGES.ORG_WEBSITE_INVALID,
      });
      return z.NEVER;
    }

    return trimmed;
  });

const optionalNullableImageUrlSchema = z
  .union([z.string(), z.null()])
  .optional()
  .transform((value, ctx): string | null | undefined => {
    if (value === undefined) return undefined;
    if (value === null || value === '') return null;

    if (value.trim().length === 0) {
      ctx.addIssue({
        code: 'custom',
        message: VALIDATION_MESSAGES.ORG_WEBSITE_INVALID,
      });
      return z.NEVER;
    }

    const trimmed = value.trim();
    if (trimmed.length > 1024) {
      ctx.addIssue({
        code: 'custom',
        message: 'Image URL must not exceed 1024 characters',
      });
      return z.NEVER;
    }

    return trimmed;
  });

const optionalTagsSchema = z
  .array(
    z
      .string({ error: VALIDATION_MESSAGES.ORG_TAG_INVALID })
      .refine((tag) => tag.trim().length > 0, {
        message: VALIDATION_MESSAGES.ORG_TAG_INVALID,
      })
      .transform((tag) => tag.trim()),
  )
  .max(20)
  .optional()
  .transform((tags) => {
    if (tags === undefined) return undefined;
    const seen = new Set<string>();
    const unique: string[] = [];
    for (const tag of tags) {
      const key = tag.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        unique.push(tag);
      }
    }
    return unique;
  });

export const createOrganizationProfileBodySchema = z
  .object({
    name: requiredTrimmedString(VALIDATION_MESSAGES.ORG_NAME_REQUIRED, 255),
    shortDescription: requiredTrimmedString(
      VALIDATION_MESSAGES.ORG_SHORT_DESCRIPTION_REQUIRED,
      500,
    ),
    about: aboutHtmlSchema,
    location: requiredTrimmedString(VALIDATION_MESSAGES.ORG_LOCATION_REQUIRED, 255),
    industry: requiredTrimmedString(VALIDATION_MESSAGES.ORG_INDUSTRY_REQUIRED, 255),
    employeeCount: optionalEmployeeCountSchema,
    websiteUrl: optionalWebsiteUrlSchema,
    tags: optionalTagsSchema,
    logoUrl: optionalNullableImageUrlSchema,
    bannerUrl: optionalNullableImageUrlSchema,
  })
  .strict();

export const updateOrganizationProfileBodySchema = createOrganizationProfileBodySchema
  .partial()
  .strict()
  .refine((payload) => Object.values(payload).some((value) => value !== undefined), {
    message: VALIDATION_MESSAGES.ORG_UPDATE_EMPTY,
  });
