import { randomUUID } from 'node:crypto';
import type {
  CreateResumeInput,
  ReplaceResumeInput,
  ResumeRecord,
} from '../../src/models/resume.model.js';
import type {
  CreateResumeResult,
  DeleteResumeResult,
  IResumeRepository,
  ReplaceResumeResult,
} from '../../src/repositories/interfaces/resume.repository.interface.js';

export class InMemoryResumeRepository implements IResumeRepository {
  private readonly records = new Map<string, ResumeRecord>();

  private clone(record: ResumeRecord): ResumeRecord {
    return {
      ...record,
      uploadedAt: new Date(record.uploadedAt),
      createdAt: new Date(record.createdAt),
      updatedAt: new Date(record.updatedAt),
    };
  }

  public async findByCandidate(candidateId: string): Promise<ResumeRecord[]> {
    return [...this.records.values()]
      .filter((record) => record.candidateId === candidateId)
      .sort((a, b) => {
        if (a.isCurrent !== b.isCurrent) {
          return a.isCurrent ? -1 : 1;
        }
        return b.uploadedAt.getTime() - a.uploadedAt.getTime();
      })
      .map((record) => this.clone(record));
  }

  public async findByIdAndCandidate(
    resumeId: string,
    candidateId: string,
  ): Promise<ResumeRecord | null> {
    const record = this.records.get(resumeId);
    if (!record || record.candidateId !== candidateId) {
      return null;
    }
    return this.clone(record);
  }

  public async createWithLimit(input: CreateResumeInput): Promise<CreateResumeResult> {
    const existing = [...this.records.values()].filter(
      (record) => record.candidateId === input.candidateId,
    );
    if (existing.length >= input.maxResumesPerUser) {
      return { status: 'limit_exceeded' };
    }

    if (input.isCurrent) {
      for (const record of existing) {
        if (record.isCurrent) {
          this.records.set(record.id, { ...record, isCurrent: false, updatedAt: input.now });
        }
      }
    }

    const created: ResumeRecord = {
      id: randomUUID(),
      candidateId: input.candidateId,
      fileName: input.fileName,
      fileUrl: input.fileUrl,
      fileSize: input.fileSize,
      mimeType: input.mimeType,
      checksumSha256: input.checksumSha256,
      isCurrent: input.isCurrent,
      scanStatus: 'PENDING',
      uploadedAt: input.now,
      createdAt: input.now,
      updatedAt: input.now,
    };

    this.records.set(created.id, created);
    return { status: 'created', resume: this.clone(created) };
  }

  public async replaceAtomic(input: ReplaceResumeInput): Promise<ReplaceResumeResult> {
    const target = this.records.get(input.targetResumeId);
    if (!target || target.candidateId !== input.candidateId) {
      return { status: 'not_found' };
    }

    const previousResume = this.clone(target);

    for (const record of this.records.values()) {
      if (record.candidateId === input.candidateId && record.isCurrent) {
        this.records.set(record.id, { ...record, isCurrent: false, updatedAt: input.now });
      }
    }

    this.records.delete(target.id);

    const created: ResumeRecord = {
      id: randomUUID(),
      candidateId: input.candidateId,
      fileName: input.fileName,
      fileUrl: input.fileUrl,
      fileSize: input.fileSize,
      mimeType: input.mimeType,
      checksumSha256: input.checksumSha256,
      isCurrent: true,
      scanStatus: 'PENDING',
      uploadedAt: input.now,
      createdAt: input.now,
      updatedAt: input.now,
    };

    this.records.set(created.id, created);
    return { status: 'replaced', resume: this.clone(created), previousResume };
  }

  public async setCurrent(resumeId: string, candidateId: string): Promise<ResumeRecord | null> {
    const target = this.records.get(resumeId);
    if (!target || target.candidateId !== candidateId) {
      return null;
    }

    for (const record of this.records.values()) {
      if (record.candidateId === candidateId && record.isCurrent) {
        this.records.set(record.id, { ...record, isCurrent: false, updatedAt: new Date() });
      }
    }

    const updated: ResumeRecord = { ...target, isCurrent: true, updatedAt: new Date() };
    this.records.set(updated.id, updated);
    return this.clone(updated);
  }

  public async deleteByIdAndCandidate(
    resumeId: string,
    candidateId: string,
  ): Promise<DeleteResumeResult | null> {
    const target = this.records.get(resumeId);
    if (!target || target.candidateId !== candidateId) {
      return null;
    }

    const deleted = this.clone(target);
    this.records.delete(resumeId);

    let promotedResume: ResumeRecord | null = null;
    if (deleted.isCurrent) {
      const [replacement] = [...this.records.values()]
        .filter((record) => record.candidateId === candidateId)
        .sort((a, b) => {
          const uploadedDiff = b.uploadedAt.getTime() - a.uploadedAt.getTime();
          if (uploadedDiff !== 0) return uploadedDiff;
          const createdDiff = b.createdAt.getTime() - a.createdAt.getTime();
          if (createdDiff !== 0) return createdDiff;
          return b.id.localeCompare(a.id);
        });

      if (replacement) {
        const promoted: ResumeRecord = {
          ...replacement,
          isCurrent: true,
          updatedAt: new Date(),
        };
        this.records.set(promoted.id, promoted);
        promotedResume = this.clone(promoted);
      }
    }

    return { deleted, promotedResume };
  }

  // Test helper to simulate malware scan updates.
  public setScanStatus(resumeId: string, scanStatus: ResumeRecord['scanStatus']): void {
    const target = this.records.get(resumeId);
    if (target) {
      this.records.set(resumeId, { ...target, scanStatus });
    }
  }
}
