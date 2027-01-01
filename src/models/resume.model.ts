export type ResumeScanStatus = 'PENDING' | 'CLEAN' | 'INFECTED' | 'FAILED';

export interface ResumeRecord {
  id: string;
  candidateId: string;
  fileName: string;
  fileUrl: string;
  fileSize: number;
  mimeType: string;
  checksumSha256: string;
  isCurrent: boolean;
  scanStatus: ResumeScanStatus;
  uploadedAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

export interface CreateResumeInput {
  candidateId: string;
  fileName: string;
  fileUrl: string;
  fileSize: number;
  mimeType: string;
  checksumSha256: string;
  isCurrent: boolean;
  maxResumesPerUser: number;
  now: Date;
}

export interface ReplaceResumeInput {
  candidateId: string;
  targetResumeId: string;
  fileName: string;
  fileUrl: string;
  fileSize: number;
  mimeType: string;
  checksumSha256: string;
  now: Date;
}
