import type { RequestHandler } from 'express';
import multer, { MulterError } from 'multer';
import { RESUME_CONFIG, RESPONSE_MESSAGES } from '../constants/index.js';
import { AppError } from '../errors/app.error.js';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: RESUME_CONFIG.MAX_SIZE_BYTES,
    files: 1,
  },
}).single(RESUME_CONFIG.UPLOAD_FIELD_NAME);

export const resumeUploadMiddleware: RequestHandler = (req, res, next) => {
  upload(req, res, (err: unknown) => {
    if (!err) {
      next();
      return;
    }

    if (err instanceof MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        next(AppError.badRequest(RESPONSE_MESSAGES.RESUME_FILE_TOO_LARGE));
        return;
      }
      if (err.code === 'LIMIT_UNEXPECTED_FILE' || err.code === 'LIMIT_FILE_COUNT') {
        next(AppError.badRequest(RESPONSE_MESSAGES.RESUME_SINGLE_FILE_ONLY));
        return;
      }
      next(AppError.badRequest(RESPONSE_MESSAGES.BAD_REQUEST));
      return;
    }

    next(err);
  });
};
