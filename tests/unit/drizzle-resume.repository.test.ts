import { describe, expect, it, vi } from 'vitest';
import type { Database } from '../../src/db/index.js';
import type { ResumeRecord } from '../../src/models/resume.model.js';
import { DrizzleResumeRepository } from '../../src/repositories/implementations/drizzle-resume.repository.js';

function makeRecord(overrides: Partial<ResumeRecord> = {}): ResumeRecord {
  const now = new Date('2026-12-30T10:00:00.000Z');
  return {
    id: 'res-1',
    candidateId: 'cand-1',
    fileName: 'cv.pdf',
    fileUrl: 'cand-1/file.pdf',
    fileSize: 1024,
    mimeType: 'application/pdf',
    checksumSha256: 'a'.repeat(64),
    isCurrent: false,
    scanStatus: 'PENDING',
    uploadedAt: now,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

function createFakeTransactionDb(options: {
  deleted: ResumeRecord | null;
  replacement?: ResumeRecord | null;
  promoted?: ResumeRecord | null;
}) {
  const lockFor = vi.fn().mockResolvedValue([{ id: 'cand-1' }]);
  const deleteReturning = vi.fn().mockResolvedValue(options.deleted ? [options.deleted] : []);
  const selectLimit = vi.fn().mockResolvedValue(options.replacement ? [options.replacement] : []);
  const updateSet = vi.fn();
  const updateReturning = vi.fn().mockResolvedValue(options.promoted ? [options.promoted] : []);

  let selectCall = 0;
  const tx = {
    select: vi.fn(() => {
      selectCall += 1;
      if (selectCall === 1) {
        return { from: () => ({ where: () => ({ for: lockFor }) }) };
      }
      return {
        from: () => ({
          where: () => ({
            orderBy: () => ({ limit: selectLimit }),
          }),
        }),
      };
    }),
    delete: vi.fn(() => ({
      where: () => ({ returning: deleteReturning }),
    })),
    update: vi.fn(() => ({
      set: (values: unknown) => {
        updateSet(values);
        return {
          where: () => ({ returning: updateReturning }),
        };
      },
    })),
  };

  const db = {
    transaction: vi.fn(async (cb: (client: typeof tx) => Promise<unknown>) => cb(tx)),
  } as unknown as Database;

  return { db, tx, lockFor, selectLimit, updateSet };
}

describe('DrizzleResumeRepository.deleteByIdAndCandidate', () => {
  it('promotes the latest remaining resume inside the same transaction when deleting the current resume', async () => {
    const deleted = makeRecord({ id: 'res-current', isCurrent: true });
    const replacement = makeRecord({ id: 'res-next', isCurrent: false });
    const promoted = makeRecord({ id: 'res-next', isCurrent: true });

    const { db, tx, lockFor, updateSet } = createFakeTransactionDb({
      deleted,
      replacement,
      promoted,
    });
    const repo = new DrizzleResumeRepository(db);

    const result = await repo.deleteByIdAndCandidate('res-current', 'cand-1');

    expect(db.transaction).toHaveBeenCalledOnce();
    expect(lockFor).toHaveBeenCalledWith('update');
    expect(tx.update).toHaveBeenCalledOnce();
    expect(updateSet).toHaveBeenCalledWith(expect.objectContaining({ isCurrent: true }));
    expect(result).toEqual({ deleted, promotedResume: promoted });
  });

  it('does not promote or run an update when deleting an inactive resume', async () => {
    const deleted = makeRecord({ id: 'res-inactive', isCurrent: false });
    const { db, tx } = createFakeTransactionDb({ deleted });
    const repo = new DrizzleResumeRepository(db);

    const result = await repo.deleteByIdAndCandidate('res-inactive', 'cand-1');

    expect(db.transaction).toHaveBeenCalledOnce();
    expect(tx.update).not.toHaveBeenCalled();
    expect(result).toEqual({ deleted, promotedResume: null });
  });

  it('returns promotedResume as null when deleting the only remaining resume', async () => {
    const deleted = makeRecord({ id: 'res-only', isCurrent: true });
    const { db, tx } = createFakeTransactionDb({ deleted, replacement: null });
    const repo = new DrizzleResumeRepository(db);

    const result = await repo.deleteByIdAndCandidate('res-only', 'cand-1');

    expect(tx.update).not.toHaveBeenCalled();
    expect(result).toEqual({ deleted, promotedResume: null });
  });

  it('returns null when the target resume does not exist or belongs to another candidate', async () => {
    const { db, tx } = createFakeTransactionDb({ deleted: null });
    const repo = new DrizzleResumeRepository(db);

    const result = await repo.deleteByIdAndCandidate('missing', 'cand-1');

    expect(tx.update).not.toHaveBeenCalled();
    expect(result).toBeNull();
  });
});
