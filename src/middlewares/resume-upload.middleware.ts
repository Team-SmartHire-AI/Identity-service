import path from 'node:path';
import type { RequestHandler } from 'express';
import multer, { MulterError } from 'multer';
import { RESUME_CONFIG, RESPONSE_MESSAGES } from '../constants/index.js';
import { AppError } from '../errors/app.error.js';
import { sanitizeResumeFilename } from '../validators/resume.validator.js';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: RESUME_CONFIG.MAX_SIZE_BYTES,
    files: RESUME_CONFIG.MAX_MULTIPART_FILES,
    fields: RESUME_CONFIG.MAX_MULTIPART_FIELDS,
    parts: RESUME_CONFIG.MAX_MULTIPART_PARTS,
    fieldNameSize: RESUME_CONFIG.MAX_MULTIPART_FIELD_NAME_SIZE,
    fieldSize: RESUME_CONFIG.MAX_MULTIPART_FIELD_SIZE,
    headerPairs: RESUME_CONFIG.MAX_MULTIPART_HEADER_PAIRS,
  },
  fileFilter: (_req, file, cb) => {
    const extension = path.extname(sanitizeResumeFilename(file.originalname)).toLowerCase();
    const isAllowedExt = (RESUME_CONFIG.ALLOWED_EXTENSIONS as readonly string[]).includes(
      extension,
    );
    const isAllowedMime = (RESUME_CONFIG.ALLOWED_MIME_TYPES as readonly string[]).includes(
      file.mimetype,
    );
    if (!isAllowedExt || !isAllowedMime) {
      cb(AppError.badRequest(RESPONSE_MESSAGES.RESUME_UNSUPPORTED_FORMAT));
      return;
    }
    cb(null, true);
  },
}).single(RESUME_CONFIG.UPLOAD_FIELD_NAME);

export const resumeUploadMiddleware: RequestHandler = (req, res, next) => {
  upload(req, res, (err: unknown) => {
    if (!err) {
      next();
      return;
    }

    if (err instanceof MulterError) {
      switch (err.code) {
        case 'LIMIT_FILE_SIZE':
          next(AppError.badRequest(RESPONSE_MESSAGES.RESUME_FILE_TOO_LARGE));
          return;
        case 'LIMIT_FILE_COUNT':
        case 'LIMIT_UNEXPECTED_FILE':
          next(AppError.badRequest(RESPONSE_MESSAGES.RESUME_SINGLE_FILE_ONLY));
          return;
        case 'LIMIT_FIELD_COUNT':
        case 'LIMIT_FIELD_KEY':
        case 'LIMIT_FIELD_VALUE':
          next(AppError.badRequest(RESPONSE_MESSAGES.RESUME_UNEXPECTED_FIELD));
          return;
        case 'LIMIT_PART_COUNT':
          next(AppError.badRequest(RESPONSE_MESSAGES.RESUME_TOO_MANY_PARTS));
          return;
        default:
          next(AppError.badRequest(RESPONSE_MESSAGES.BAD_REQUEST));
          return;
      }
    }

    next(err);
  });
};
