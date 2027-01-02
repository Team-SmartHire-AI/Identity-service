import { pipeline } from 'node:stream/promises';
import type { Request, Response } from 'express';
import { logger } from '../config/logger';
import { HTTP_STATUS, RESPONSE_MESSAGES } from '../constants/index';
import type { CandidateSummary } from '../services/interfaces/candidate/candidate-account.service.interface';
import type { UploadedResumeFile } from '../dtos/resume.dto';
import { AppError } from '../errors/app.error';
import type { IResumeService } from '../services/interfaces/resume.service.interface';
import { sendSuccess } from '../utils/api-response';
import type { IResumeController } from './interfaces/resume.controller.interface';

function getAuthenticatedCandidateId(res: Response): string {
  const user = res.locals.user as CandidateSummary | undefined;
  if (!user?.id) {
    throw AppError.unauthorized(RESPONSE_MESSAGES.AUTHENTICATION_REQUIRED);
  }
  return user.id;
}

function getUploadedFile(req: Request): UploadedResumeFile {
  const file = req.file;
  if (!file) {
    throw AppError.badRequest(RESPONSE_MESSAGES.RESUME_FILE_REQUIRED);
  }
  return {
    fileName: file.originalname,
    mimeType: file.mimetype,
    fileSize: file.size,
    buffer: file.buffer,
  };
}

export class ResumeController implements IResumeController {
  constructor(private readonly resumeService: IResumeService) {}

  public readonly getRules = async (_req: Request, res: Response): Promise<void> => {
    const rules = this.resumeService.getRules();
    sendSuccess(res, HTTP_STATUS.OK, RESPONSE_MESSAGES.RESUME_RULES_RETRIEVED, { rules });
  };

  public readonly listResumes = async (_req: Request, res: Response): Promise<void> => {
    const candidateId = getAuthenticatedCandidateId(res);
    const data = await this.resumeService.listResumes(candidateId);
    sendSuccess(res, HTTP_STATUS.OK, RESPONSE_MESSAGES.RESUMES_RETRIEVED, data);
  };

  public readonly uploadResume = async (req: Request, res: Response): Promise<void> => {
    const candidateId = getAuthenticatedCandidateId(res);
    const file = getUploadedFile(req);
    const resume = await this.resumeService.uploadResume(candidateId, file);
    sendSuccess(res, HTTP_STATUS.CREATED, RESPONSE_MESSAGES.RESUME_UPLOADED, { resume });
  };

  public readonly replaceResume = async (req: Request, res: Response): Promise<void> => {
    const candidateId = getAuthenticatedCandidateId(res);
    const { resumeId } = req.params as { resumeId: string };
    const file = getUploadedFile(req);
    const resume = await this.resumeService.replaceResume(candidateId, resumeId, file);
    sendSuccess(res, HTTP_STATUS.OK, RESPONSE_MESSAGES.RESUME_REPLACED, { resume });
  };

  public readonly activateResume = async (req: Request, res: Response): Promise<void> => {
    const candidateId = getAuthenticatedCandidateId(res);
    const { resumeId } = req.params as { resumeId: string };
    const resume = await this.resumeService.activateResume(candidateId, resumeId);
    sendSuccess(res, HTTP_STATUS.OK, RESPONSE_MESSAGES.RESUME_ACTIVATED, { resume });
  };

  public readonly deleteResume = async (req: Request, res: Response): Promise<void> => {
    const candidateId = getAuthenticatedCandidateId(res);
    const { resumeId } = req.params as { resumeId: string };
    await this.resumeService.deleteResume(candidateId, resumeId);
    sendSuccess(res, HTTP_STATUS.OK, RESPONSE_MESSAGES.RESUME_DELETED, null);
  };

  public readonly downloadResume = async (req: Request, res: Response): Promise<void> => {
    const candidateId = getAuthenticatedCandidateId(res);
    const { resumeId } = req.params as { resumeId: string };
    const { resume, stream } = await this.resumeService.getResumeForDownload(candidateId, resumeId);

    let clientDisconnected = false;
    const onClose = (): void => {
      if (!res.writableEnded) {
        clientDisconnected = true;
      }
    };
    res.once('close', onClose);

    // Ensure the underlying file stream is destroyed if the client disconnects
    // before the first chunk is read.
    const destroySource = (): void => {
      if ('destroy' in stream && typeof stream.destroy === 'function') {
        stream.destroy();
      }
    };

    try {
      const iterator = stream[Symbol.asyncIterator]();
      const first = await iterator.next();

      if (clientDisconnected) {
        await iterator.return?.();
        destroySource();
        return;
      }

      // Use Express's standards-compliant formatter (RFC 5987 filename* + ASCII fallback)
      // before setting our verified MIME type and security headers.
      res.attachment(resume.fileName);
      res.set({
        'Content-Type': resume.mimeType,
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'no-store',
      });

      if (first.done) {
        res.end();
        return;
      }

      async function* remainingChunks(): AsyncGenerator<Buffer | string> {
        try {
          yield first.value as Buffer | string;
          while (true) {
            const nextChunk = await iterator.next();
            if (nextChunk.done) {
              break;
            }
            yield nextChunk.value as Buffer | string;
          }
        } finally {
          await iterator.return?.();
          destroySource();
        }
      }

      await pipeline(remainingChunks(), res);
    } catch (error) {
      destroySource();
      const code = (error as NodeJS.ErrnoException).code;
      if (clientDisconnected || req.aborted || code === 'ERR_STREAM_PREMATURE_CLOSE') {
        logger.debug({ resumeId }, 'Client disconnected during resume download');
        return;
      }

      if (!res.headersSent) {
        if (code === 'ENOENT') {
          throw AppError.notFound(RESPONSE_MESSAGES.RESUME_NOT_FOUND);
        }
        logger.error({ err: error, resumeId }, 'Failed to stream resume download');
        throw AppError.internal(RESPONSE_MESSAGES.INTERNAL_SERVER_ERROR);
      }

      logger.error({ err: error, resumeId }, 'Resume download stream failed after headers sent');
      if (!res.destroyed) {
        res.destroy();
      }
    } finally {
      res.off('close', onClose);
    }
  };
}
