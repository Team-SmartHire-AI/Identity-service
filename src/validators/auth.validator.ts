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
  newPassword: z
    .string({ error: VALIDATION_MESSAGES.PASSWORD_REQUIRED })
    .regex(PASSWORD_STRENGTH_PATTERN, VALIDATION_MESSAGES.PASSWORD_STRENGTH)
    .max(128),
});

export const logoutBodySchema = z
  .object({
    allSessions: z.boolean().optional().default(false),
  })
  .optional()
  .default({ allSessions: false });
