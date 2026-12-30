import path from 'node:path';

export const RESUME_CONFIG = {
  MAX_RESUMES_PER_USER: 5,
  MAX_SIZE_BYTES: 5 * 1024 * 1024, // 5 MB
  UPLOAD_FIELD_NAME: 'file',
  STORAGE_DIR: path.resolve(process.cwd(), 'storage', 'resumes'),
  ALLOWED_EXTENSIONS: ['.pdf', '.docx'] as const,
  ALLOWED_MIME_TYPES: [
    'application/pdf',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  ] as const,
} as const;

export const RESUME_ROUTING_KEYS = {
  UPLOADED: 'identity.resume.uploaded',
  REPLACED: 'identity.resume.replaced',
} as const;
