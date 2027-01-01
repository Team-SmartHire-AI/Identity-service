export interface ResumeUploadedEventPayload {
  resumeId: string;
  candidateId: string;
  fileName: string;
  fileUrl: string;
  fileSize: number;
  mimeType: string;
  checksumSha256: string;
  isCurrent: boolean;
  uploadedAt: string;
}

export interface ResumeReplacedEventPayload extends ResumeUploadedEventPayload {
  previousResumeId: string;
}

export interface IResumeEventPublisher {
  publishResumeUploaded(payload: ResumeUploadedEventPayload): Promise<void>;
  publishResumeReplaced(payload: ResumeReplacedEventPayload): Promise<void>;
}
