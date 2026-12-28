import { z } from 'zod';
import { VALIDATION_MESSAGES } from '../constants/index.js';

const PERSONAL_EMAIL_DOMAINS = new Set([
  'gmail.com',
  'googlemail.com',
  'yahoo.com',
  'ymail.com',
  'outlook.com',
  'hotmail.com',
  'live.com',
  'msn.com',
  'icloud.com',
  'me.com',
  'mac.com',
  'aol.com',
  'proton.me',
  'protonmail.com',
  'zoho.com',
  'mail.com',
  'gmx.com',
]);

export function isBusinessEmail(email: string): boolean {
  const domain = email.trim().toLowerCase().split('@')[1];
  if (!domain) {
    return false;
  }
  return !PERSONAL_EMAIL_DOMAINS.has(domain);
}

export const passwordPolicySchema = z
  .string({ error: VALIDATION_MESSAGES.PASSWORD_REQUIRED })
  .min(8, VALIDATION_MESSAGES.PASSWORD_MIN_LENGTH)
  .max(20, VALIDATION_MESSAGES.PASSWORD_MAX_LENGTH)
  .regex(/\d/, VALIDATION_MESSAGES.PASSWORD_NUMBER_REQUIRED)
  .regex(/[^A-Za-z0-9]/, VALIDATION_MESSAGES.PASSWORD_SPECIAL_REQUIRED);

export const registerBodySchema = z.object({
  fullName: z
    .string({ error: VALIDATION_MESSAGES.FULL_NAME_REQUIRED })
    .trim()
    .min(2, VALIDATION_MESSAGES.FULL_NAME_MIN)
    .max(255),
  email: z.string().trim().toLowerCase().email(VALIDATION_MESSAGES.EMAIL_INVALID).max(255),
  password: passwordPolicySchema,
  role: z.enum(['candidate']).optional().default('candidate'),
});

export const loginBodySchema = z.object({
  email: z.string().trim().toLowerCase().email(VALIDATION_MESSAGES.EMAIL_INVALID).max(255),
  password: z
    .string({ error: VALIDATION_MESSAGES.PASSWORD_REQUIRED })
    .min(8, VALIDATION_MESSAGES.PASSWORD_REQUIRED)
    .max(20, VALIDATION_MESSAGES.PASSWORD_MAX_LENGTH),
});

export const recruiterRegisterBodySchema = z.object({
  companyName: z
    .string({ error: VALIDATION_MESSAGES.COMPANY_NAME_REQUIRED })
    .trim()
    .min(2, VALIDATION_MESSAGES.COMPANY_NAME_MIN)
    .max(255),
  email: z
    .string({ error: VALIDATION_MESSAGES.EMAIL_INVALID })
    .trim()
    .toLowerCase()
    .email(VALIDATION_MESSAGES.EMAIL_INVALID)
    .max(255)
    .refine(isBusinessEmail, VALIDATION_MESSAGES.BUSINESS_EMAIL_REQUIRED),
  password: passwordPolicySchema,
});

const otpPurposeSchema = z
  .enum(['EMAIL_VERIFICATION', 'PASSWORD_RESET'])
  .optional()
  .default('EMAIL_VERIFICATION');

export const verifyOtpBodySchema = z.object({
  email: z.string().trim().toLowerCase().email(VALIDATION_MESSAGES.EMAIL_INVALID).max(255),
  otp: z
    .string({ error: VALIDATION_MESSAGES.OTP_INVALID })
    .trim()
    .regex(/^\d{6}$/, VALIDATION_MESSAGES.OTP_INVALID),
  purpose: otpPurposeSchema,
});

export const resendOtpBodySchema = z.object({
  email: z.string().trim().toLowerCase().email(VALIDATION_MESSAGES.EMAIL_INVALID).max(255),
  purpose: otpPurposeSchema,
});

export const forgotPasswordBodySchema = z.object({
  email: z.string().trim().toLowerCase().email(VALIDATION_MESSAGES.EMAIL_INVALID).max(255),
});

export const resetPasswordBodySchema = z.object({
  token: z
    .string({ error: VALIDATION_MESSAGES.RESET_TOKEN_REQUIRED })
    .trim()
    .min(16, VALIDATION_MESSAGES.RESET_TOKEN_REQUIRED)
    .max(256),
  newPassword: passwordPolicySchema,
});

export const logoutBodySchema = z
  .object({
    allSessions: z.boolean().optional().default(false),
  })
  .optional()
  .default({ allSessions: false });
