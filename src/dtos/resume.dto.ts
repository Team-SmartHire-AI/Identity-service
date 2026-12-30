import type { ResumeScanStatus } from '../models/resume.model.js';

export interface ResumeDto {
  id: string;
  fileName: string;
  fileSize: number;
  mimeType: string;
  isCurrent: boolean;
  scanStatus: ResumeScanStatus;
  uploadedAt: string;
}

export interface ResumeRulesDto {
  acceptedFormats: string[];
  acceptedMimeTypes: string[];
  maxSizeBytes: number;
  maxResumesPerUser: number;
}

export interface ResumeListDto {
  resumes: ResumeDto[];
  currentResume: ResumeDto | null;
  totalCount: number;
  maxResumesPerUser: number;
}

export interface UploadedResumeFile {
  fileName: string;
  mimeType: string;
  fileSize: number;
  buffer: Buffer;
}

export interface ResumeDownloadResult {
  resume: ResumeDto;
  stream: NodeJS.ReadableStream;
}
