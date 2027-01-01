import path from 'node:path';

export const RESUME_CONFIG = {
  MAX_RESUMES_PER_USER: 5,
  MAX_SIZE_BYTES: 5 * 1024 * 1024, // 5 MB
  MAX_MULTIPART_FILES: 1,
  MAX_MULTIPART_FIELDS: 0,
  MAX_MULTIPART_PARTS: 1,
  MAX_MULTIPART_FIELD_NAME_SIZE: 64,
  MAX_MULTIPART_FIELD_SIZE: 1024, // 1 KB cap on accidental field values
  MAX_MULTIPART_HEADER_PAIRS: 20,
  UPLOAD_FIELD_NAME: 'file',
  STORAGE_DIR: path.resolve(process.cwd(), 'storage', 'resumes'),
  ALLOWED_EXTENSIONS: ['.pdf', '.docx'] as const,
  ALLOWED_MIME_TYPES: [
    'application/pdf',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  ] as const,
} as const;

export const RESUME_UPLOAD_LIMITS = {
  WINDOW_MS: 15 * 60_000, // 15 minutes
  PER_CANDIDATE: 15,
  PER_IP: 30,
} as const;

export const RESUME_ROUTING_KEYS = {
  UPLOADED: 'identity.resume.uploaded',
  REPLACED: 'identity.resume.replaced',
} as const;
