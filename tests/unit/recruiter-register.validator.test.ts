import { describe, expect, it } from 'vitest';
import { VALIDATION_MESSAGES } from '../../src/constants/index.js';
import { recruiterRegisterBodySchema } from '../../src/validators/auth.validator.js';

describe('recruiterRegisterBodySchema', () => {
  it('accepts valid companyName, business email, and password and strips privileged fields', () => {
    const result = recruiterRegisterBodySchema.safeParse({
      companyName: '  Acme Hiring Inc.  ',
      email: '  HR@AcmeCorp.com  ',
      password: 'Password@123',
      role: 'ADMIN',
      status: 'ACTIVE',
    });

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data).toEqual({
        companyName: 'Acme Hiring Inc.',
        email: 'hr@acmecorp.com',
        password: 'Password@123',
      });
      expect(result.data).not.toHaveProperty('role');
      expect(result.data).not.toHaveProperty('status');
    }
  });

  it('rejects missing or empty companyName', () => {
    const missing = recruiterRegisterBodySchema.safeParse({
      email: 'hr@acmecorp.com',
      password: 'Password@123',
    });
    const empty = recruiterRegisterBodySchema.safeParse({
      companyName: '   ',
      email: 'hr@acmecorp.com',
      password: 'Password@123',
    });

    expect(missing.success).toBe(false);
    expect(empty.success).toBe(false);
  });

  it('rejects personal email domains', () => {
    const gmail = recruiterRegisterBodySchema.safeParse({
      companyName: 'Acme Corp',
      email: 'recruiter@gmail.com',
      password: 'Password@123',
    });

    expect(gmail.success).toBe(false);
    if (!gmail.success) {
      expect(
        gmail.error.issues.some((i) => i.message === VALIDATION_MESSAGES.BUSINESS_EMAIL_REQUIRED),
      ).toBe(true);
    }
  });

  it('rejects invalid email format', () => {
    const result = recruiterRegisterBodySchema.safeParse({
      companyName: 'Acme Corp',
      email: 'not-an-email',
      password: 'Password@123',
    });

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0]?.message).toBe(VALIDATION_MESSAGES.EMAIL_INVALID);
    }
  });

  it('rejects passwords violating length, number, or special character policy', () => {
    const cases = [
      { password: 'Pass@1', expected: VALIDATION_MESSAGES.PASSWORD_MIN_LENGTH },
      { password: 'Password@1234567890123', expected: VALIDATION_MESSAGES.PASSWORD_MAX_LENGTH },
      { password: 'Password@abc', expected: VALIDATION_MESSAGES.PASSWORD_NUMBER_REQUIRED },
      { password: 'Password123', expected: VALIDATION_MESSAGES.PASSWORD_SPECIAL_REQUIRED },
    ];

    for (const testCase of cases) {
      const result = recruiterRegisterBodySchema.safeParse({
        companyName: 'Acme Corp',
        email: 'hr@acmecorp.com',
        password: testCase.password,
      });

      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error.issues.some((i) => i.message === testCase.expected)).toBe(true);
      }
    }
  });
});
