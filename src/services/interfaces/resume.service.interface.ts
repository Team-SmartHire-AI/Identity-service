import type {
  ResumeDownloadResult,
  ResumeDto,
  ResumeListDto,
  ResumeRulesDto,
  UploadedResumeFile,
} from '../../dtos/resume.dto.js';

export interface IResumeService {
  getRules(): ResumeRulesDto;
  listResumes(candidateId: string): Promise<ResumeListDto>;
  uploadResume(candidateId: string, file: UploadedResumeFile): Promise<ResumeDto>;
  replaceResume(
    candidateId: string,
    targetResumeId: string,
    file: UploadedResumeFile,
  ): Promise<ResumeDto>;
  activateResume(candidateId: string, resumeId: string): Promise<ResumeDto>;
  deleteResume(candidateId: string, resumeId: string): Promise<void>;
  getResumeForDownload(candidateId: string, resumeId: string): Promise<ResumeDownloadResult>;
}
