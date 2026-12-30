import type { Request, Response } from 'express';
import { HTTP_STATUS, RESPONSE_MESSAGES } from '../constants/index.js';
import type { AuthUserDto } from '../dtos/auth.dto.js';
import type { UploadedResumeFile } from '../dtos/resume.dto.js';
import { AppError } from '../errors/app.error.js';
import type { IResumeService } from '../services/interfaces/resume.service.interface.js';
import { sendSuccess } from '../utils/api-response.js';
import type { IResumeController } from './interfaces/resume.controller.interface.js';

function getAuthenticatedCandidateId(res: Response): string {
  const user = res.locals.user as AuthUserDto | undefined;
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

    res.set({
      'Content-Type': resume.mimeType,
      'Content-Disposition': `attachment; filename="${resume.fileName}"`,
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'no-store',
    });

    stream.pipe(res);
  };
}
