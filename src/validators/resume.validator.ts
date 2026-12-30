import path from 'node:path';
import { z } from 'zod';
import { VALIDATION_MESSAGES, type RESUME_CONFIG } from '../constants/index.js';

export const resumeIdParamsSchema = z.object({
  resumeId: z.uuid(VALIDATION_MESSAGES.RESUME_ID_INVALID),
});

export interface ValidatedResumeFile {
  originalFilename: string;
  extension: '.pdf' | '.docx';
  mimeType: (typeof RESUME_CONFIG.ALLOWED_MIME_TYPES)[number];
}

const PDF_MAGIC = Buffer.from([0x25, 0x50, 0x44, 0x46, 0x2d]); // %PDF-
const ZIP_MAGIC = Buffer.from([0x50, 0x4b, 0x03, 0x04]); // PK..
const DOCX_CONTENT_TYPES = Buffer.from('[Content_Types].xml', 'utf8');
const MAX_FILENAME_LENGTH = 255;

export function sanitizeResumeFilename(rawName: string): string {
  const baseName = path.posix.basename(rawName.replace(/\\/g, '/'));
  // Remove control chars, quotes, and semicolons that can break headers
  // eslint-disable-next-line no-control-regex
  const cleaned = baseName.replace(/[\u0000-\u001f\u007f"';<>|:*?]/g, '_').trim();
  if (!cleaned) {
    return 'resume';
  }
  if (cleaned.length <= MAX_FILENAME_LENGTH) {
    return cleaned;
  }
  const ext = path.extname(cleaned);
  const stem = cleaned.slice(0, MAX_FILENAME_LENGTH - ext.length);
  return `${stem}${ext}`;
}

export function detectVerifiedResumeType(
  buffer: Buffer,
  extension: string,
): {
  extension: '.pdf' | '.docx';
  mimeType: (typeof RESUME_CONFIG.ALLOWED_MIME_TYPES)[number];
} | null {
  if (
    extension === '.pdf' &&
    buffer.length >= PDF_MAGIC.length &&
    buffer.subarray(0, PDF_MAGIC.length).equals(PDF_MAGIC)
  ) {
    return { extension: '.pdf', mimeType: 'application/pdf' };
  }

  if (
    extension === '.docx' &&
    buffer.length >= ZIP_MAGIC.length &&
    buffer.subarray(0, ZIP_MAGIC.length).equals(ZIP_MAGIC) &&
    buffer.includes(DOCX_CONTENT_TYPES)
  ) {
    return {
      extension: '.docx',
      mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    };
  }

  return null;
}
