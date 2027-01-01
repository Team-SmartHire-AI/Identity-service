import { createHash, randomUUID } from 'node:crypto';
import path from 'node:path';
import { logger } from '../config/logger.js';
import { LOG_MESSAGES, RESUME_CONFIG, RESPONSE_MESSAGES } from '../constants/index.js';
import type {
  ResumeDownloadResult,
  ResumeDto,
  ResumeListDto,
  ResumeRulesDto,
  UploadedResumeFile,
} from '../dtos/resume.dto.js';
import { AppError } from '../errors/app.error.js';
import { ResumeMapper } from '../mappers/resume.mapper.js';
import type { ResumeRecord } from '../models/resume.model.js';
import type { IResumeRepository } from '../repositories/interfaces/resume.repository.interface.js';
import {
  detectVerifiedResumeType,
  sanitizeResumeFilename,
} from '../validators/resume.validator.js';
import type { IFileStorageService } from './interfaces/file-storage.interface.js';
import type { IResumeEventPublisher } from './interfaces/resume-event-publisher.interface.js';
import type { IResumeService } from './interfaces/resume.service.interface.js';

interface PreparedResumeFile {
  fileName: string;
  fileUrl: string;
  mimeType: (typeof RESUME_CONFIG.ALLOWED_MIME_TYPES)[number];
  fileSize: number;
  checksumSha256: string;
}

export class ResumeService implements IResumeService {
  constructor(
    private readonly resumeRepository: IResumeRepository,
    private readonly fileStorage: IFileStorageService,
    private readonly eventPublisher: IResumeEventPublisher,
  ) {}

  public getRules(): ResumeRulesDto {
    return {
      acceptedFormats: [...RESUME_CONFIG.ALLOWED_EXTENSIONS],
      acceptedMimeTypes: [...RESUME_CONFIG.ALLOWED_MIME_TYPES],
      maxSizeBytes: RESUME_CONFIG.MAX_SIZE_BYTES,
      maxResumesPerUser: RESUME_CONFIG.MAX_RESUMES_PER_USER,
    };
  }

  public async listResumes(candidateId: string): Promise<ResumeListDto> {
    const records = await this.resumeRepository.findByCandidate(candidateId);
    const resumes = records.map(ResumeMapper.toDto);
    const currentResume = resumes.find((item) => item.isCurrent) ?? null;

    return {
      resumes,
      currentResume,
      totalCount: resumes.length,
      maxResumesPerUser: RESUME_CONFIG.MAX_RESUMES_PER_USER,
    };
  }

  public async uploadResume(candidateId: string, file: UploadedResumeFile): Promise<ResumeDto> {
    const prepared = this.validateAndPrepareFile(candidateId, file);
    await this.fileStorage.save(prepared.fileUrl, file.buffer);

    let result;
    try {
      result = await this.resumeRepository.createWithLimit({
        candidateId,
        fileName: prepared.fileName,
        fileUrl: prepared.fileUrl,
        fileSize: prepared.fileSize,
        mimeType: prepared.mimeType,
        checksumSha256: prepared.checksumSha256,
        isCurrent: true,
        maxResumesPerUser: RESUME_CONFIG.MAX_RESUMES_PER_USER,
        now: new Date(),
      });
    } catch (error) {
      await this.safeDeleteFile(prepared.fileUrl);
      throw error;
    }

    if (result.status === 'limit_exceeded') {
      await this.safeDeleteFile(prepared.fileUrl);
      throw AppError.conflict(RESPONSE_MESSAGES.RESUME_LIMIT_EXCEEDED);
    }

    await this.publishUploadedEvent(result.resume);
    return ResumeMapper.toDto(result.resume);
  }

  public async replaceResume(
    candidateId: string,
    targetResumeId: string,
    file: UploadedResumeFile,
  ): Promise<ResumeDto> {
    const existing = await this.resumeRepository.findByIdAndCandidate(targetResumeId, candidateId);
    if (!existing) {
      throw AppError.notFound(RESPONSE_MESSAGES.RESUME_NOT_FOUND);
    }

    const prepared = this.validateAndPrepareFile(candidateId, file);
    await this.fileStorage.save(prepared.fileUrl, file.buffer);

    let result;
    try {
      result = await this.resumeRepository.replaceAtomic({
        candidateId,
        targetResumeId,
        fileName: prepared.fileName,
        fileUrl: prepared.fileUrl,
        fileSize: prepared.fileSize,
        mimeType: prepared.mimeType,
        checksumSha256: prepared.checksumSha256,
        now: new Date(),
      });
    } catch (error) {
      // Failed replacement cleans up the new file; previous resume stays current.
      await this.safeDeleteFile(prepared.fileUrl);
      throw error;
    }

    if (result.status === 'not_found') {
      await this.safeDeleteFile(prepared.fileUrl);
      throw AppError.notFound(RESPONSE_MESSAGES.RESUME_NOT_FOUND);
    }

    await this.safeDeleteFile(result.previousResume.fileUrl);
    await this.publishReplacedEvent(result.resume, result.previousResume.id);
    return ResumeMapper.toDto(result.resume);
  }

  public async activateResume(candidateId: string, resumeId: string): Promise<ResumeDto> {
    const updated = await this.resumeRepository.setCurrent(resumeId, candidateId);
    if (!updated) {
      throw AppError.notFound(RESPONSE_MESSAGES.RESUME_NOT_FOUND);
    }
    return ResumeMapper.toDto(updated);
  }

  public async deleteResume(candidateId: string, resumeId: string): Promise<void> {
    const result = await this.resumeRepository.deleteByIdAndCandidate(resumeId, candidateId);
    if (!result) {
      throw AppError.notFound(RESPONSE_MESSAGES.RESUME_NOT_FOUND);
    }
    await this.safeDeleteFile(result.deleted.fileUrl);
  }

  public async getResumeForDownload(
    candidateId: string,
    resumeId: string,
  ): Promise<ResumeDownloadResult> {
    const record = await this.resumeRepository.findByIdAndCandidate(resumeId, candidateId);
    if (!record) {
      throw AppError.notFound(RESPONSE_MESSAGES.RESUME_NOT_FOUND);
    }
    if (record.scanStatus === 'INFECTED') {
      throw AppError.forbidden(RESPONSE_MESSAGES.RESUME_DOWNLOAD_BLOCKED);
    }

    let stream: NodeJS.ReadableStream;
    try {
      stream = await this.fileStorage.getReadStream(record.fileUrl);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
        throw AppError.notFound(RESPONSE_MESSAGES.RESUME_NOT_FOUND);
      }
      throw error;
    }

    return {
      resume: ResumeMapper.toDto(record),
      stream,
    };
  }

  private validateAndPrepareFile(
    candidateId: string,
    file: UploadedResumeFile,
  ): PreparedResumeFile {
    if (!file.buffer || file.fileSize === 0 || file.buffer.length === 0) {
      throw AppError.badRequest(RESPONSE_MESSAGES.RESUME_FILE_EMPTY);
    }
    if (file.fileSize > RESUME_CONFIG.MAX_SIZE_BYTES) {
      throw AppError.badRequest(RESPONSE_MESSAGES.RESUME_FILE_TOO_LARGE);
    }

    const fileName = sanitizeResumeFilename(file.fileName);
    const extension = path.extname(fileName).toLowerCase();
    const isAllowedExtension = (RESUME_CONFIG.ALLOWED_EXTENSIONS as readonly string[]).includes(
      extension,
    );
    const isAllowedMime = (RESUME_CONFIG.ALLOWED_MIME_TYPES as readonly string[]).includes(
      file.mimeType,
    );

    if (!isAllowedExtension || !isAllowedMime) {
      throw AppError.badRequest(RESPONSE_MESSAGES.RESUME_UNSUPPORTED_FORMAT);
    }

    const verified = detectVerifiedResumeType(file.buffer, extension);
    if (!verified || verified.mimeType !== file.mimeType) {
      throw AppError.badRequest(RESPONSE_MESSAGES.RESUME_UNSUPPORTED_FORMAT);
    }

    const checksumSha256 = createHash('sha256').update(file.buffer).digest('hex');
    const fileUrl = `${candidateId}/${randomUUID()}${verified.extension}`;

    return {
      fileName,
      fileUrl,
      mimeType: verified.mimeType,
      fileSize: file.buffer.length,
      checksumSha256,
    };
  }

  private async safeDeleteFile(fileUrl: string): Promise<void> {
    try {
      await this.fileStorage.delete(fileUrl);
    } catch (error) {
      logger.warn({ err: error, fileUrl }, LOG_MESSAGES.RESUME_FILE_CLEANUP_FAILED);
    }
  }

  private async publishUploadedEvent(resume: ResumeRecord): Promise<void> {
    try {
      await this.eventPublisher.publishResumeUploaded({
        resumeId: resume.id,
        candidateId: resume.candidateId,
        fileName: resume.fileName,
        fileUrl: resume.fileUrl,
        fileSize: resume.fileSize,
        mimeType: resume.mimeType,
        checksumSha256: resume.checksumSha256,
        isCurrent: resume.isCurrent,
        uploadedAt: resume.uploadedAt.toISOString(),
      });
    } catch (error) {
      logger.warn({ err: error, resumeId: resume.id }, LOG_MESSAGES.RESUME_EVENT_PUBLISH_FAILED);
    }
  }

  private async publishReplacedEvent(
    resume: ResumeRecord,
    previousResumeId: string,
  ): Promise<void> {
    try {
      await this.eventPublisher.publishResumeReplaced({
        resumeId: resume.id,
        previousResumeId,
        candidateId: resume.candidateId,
        fileName: resume.fileName,
        fileUrl: resume.fileUrl,
        fileSize: resume.fileSize,
        mimeType: resume.mimeType,
        checksumSha256: resume.checksumSha256,
        isCurrent: resume.isCurrent,
        uploadedAt: resume.uploadedAt.toISOString(),
      });
    } catch (error) {
      logger.warn({ err: error, resumeId: resume.id }, LOG_MESSAGES.RESUME_EVENT_PUBLISH_FAILED);
    }
  }
}
