import type {
  CreateResumeInput,
  ReplaceResumeInput,
  ResumeRecord,
} from '../../models/resume.model.js';

export type CreateResumeResult =
  { status: 'created'; resume: ResumeRecord } | { status: 'limit_exceeded' };

export type ReplaceResumeResult =
  | { status: 'replaced'; resume: ResumeRecord; previousResume: ResumeRecord }
  | { status: 'not_found' };

export interface DeleteResumeResult {
  deleted: ResumeRecord;
  promotedResume: ResumeRecord | null;
}

export interface IResumeRepository {
  findByCandidate(candidateId: string): Promise<ResumeRecord[]>;
  findByIdAndCandidate(resumeId: string, candidateId: string): Promise<ResumeRecord | null>;
  createWithLimit(input: CreateResumeInput): Promise<CreateResumeResult>;
  replaceAtomic(input: ReplaceResumeInput): Promise<ReplaceResumeResult>;
  setCurrent(resumeId: string, candidateId: string): Promise<ResumeRecord | null>;
  deleteByIdAndCandidate(resumeId: string, candidateId: string): Promise<DeleteResumeResult | null>;
}
