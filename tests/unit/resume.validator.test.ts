import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  detectVerifiedResumeType,
  resumeIdParamsSchema,
  sanitizeResumeFilename,
} from '../../src/validators/resume.validator.js';

describe('resume.validator', () => {
  it('accepts valid UUID resumeId and rejects invalid values', () => {
    expect(resumeIdParamsSchema.safeParse({ resumeId: randomUUID() }).success).toBe(true);
    expect(resumeIdParamsSchema.safeParse({ resumeId: 'not-a-uuid' }).success).toBe(false);
  });

  it('sanitizes directory traversal and unsafe header characters from filenames', () => {
    expect(sanitizeResumeFilename('../../etc/passwd.pdf')).toBe('passwd.pdf');
    expect(sanitizeResumeFilename('C:\\Users\\test\\my"cv;.pdf')).toBe('my_cv_.pdf');
    expect(sanitizeResumeFilename('')).toBe('resume');

    const longName = `${'a'.repeat(300)}.pdf`;
    const sanitized = sanitizeResumeFilename(longName);
    expect(sanitized.length).toBe(255);
    expect(sanitized.endsWith('.pdf')).toBe(true);
  });

  it('detects valid PDF and DOCX magic bytes and rejects spoofed files', () => {
    const pdf = Buffer.from('%PDF-1.7 fake content');
    expect(detectVerifiedResumeType(pdf, '.pdf')).toEqual({
      extension: '.pdf',
      mimeType: 'application/pdf',
    });

    const docx = Buffer.concat([
      Buffer.from([0x50, 0x4b, 0x03, 0x04]),
      Buffer.from('[Content_Types].xml word/document.xml'),
    ]);
    expect(detectVerifiedResumeType(docx, '.docx')).toEqual({
      extension: '.docx',
      mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    });

    const fakePdf = Buffer.from('plain text disguised as pdf');
    expect(detectVerifiedResumeType(fakePdf, '.pdf')).toBeNull();

    const randomZip = Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.from('zip')]);
    expect(detectVerifiedResumeType(randomZip, '.docx')).toBeNull();
  });
});
