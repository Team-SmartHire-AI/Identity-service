import { and, desc, eq, sql } from 'drizzle-orm';
import type { Database } from '../../db/index.js';
import { candidateResumes, users } from '../../db/schema/index.js';
import type {
  CreateResumeInput,
  ReplaceResumeInput,
  ResumeRecord,
} from '../../models/resume.model.js';
import type {
  CreateResumeResult,
  DeleteResumeResult,
  IResumeRepository,
  ReplaceResumeResult,
} from '../interfaces/resume.repository.interface.js';

export class DrizzleResumeRepository implements IResumeRepository {
  constructor(private readonly db: Database) {}

  public async findByCandidate(candidateId: string): Promise<ResumeRecord[]> {
    return this.db
      .select()
      .from(candidateResumes)
      .where(eq(candidateResumes.candidateId, candidateId))
      .orderBy(desc(candidateResumes.isCurrent), desc(candidateResumes.uploadedAt));
  }

  public async findByIdAndCandidate(
    resumeId: string,
    candidateId: string,
  ): Promise<ResumeRecord | null> {
    const [found] = await this.db
      .select()
      .from(candidateResumes)
      .where(and(eq(candidateResumes.id, resumeId), eq(candidateResumes.candidateId, candidateId)))
      .limit(1);
    return found ?? null;
  }

  public async createWithLimit(input: CreateResumeInput): Promise<CreateResumeResult> {
    return this.db.transaction(async (tx) => {
      // Lock the user row so concurrent uploads cannot exceed the max-5 limit.
      await tx
        .select({ id: users.id })
        .from(users)
        .where(eq(users.id, input.candidateId))
        .for('update');

      const [countRow] = await tx
        .select({ count: sql<number>`count(*)::int` })
        .from(candidateResumes)
        .where(eq(candidateResumes.candidateId, input.candidateId));

      if ((countRow?.count ?? 0) >= input.maxResumesPerUser) {
        return { status: 'limit_exceeded' };
      }

      if (input.isCurrent) {
        await tx
          .update(candidateResumes)
          .set({ isCurrent: false, updatedAt: input.now })
          .where(
            and(
              eq(candidateResumes.candidateId, input.candidateId),
              eq(candidateResumes.isCurrent, true),
            ),
          );
      }

      const [created] = await tx
        .insert(candidateResumes)
        .values({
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
        })
        .returning();

      if (!created) {
        throw new Error('PostgreSQL insert did not return a candidate resume record');
      }

      return { status: 'created', resume: created };
    });
  }

  public async replaceAtomic(input: ReplaceResumeInput): Promise<ReplaceResumeResult> {
    return this.db.transaction(async (tx) => {
      await tx
        .select({ id: users.id })
        .from(users)
        .where(eq(users.id, input.candidateId))
        .for('update');

      const [target] = await tx
        .select()
        .from(candidateResumes)
        .where(
          and(
            eq(candidateResumes.id, input.targetResumeId),
            eq(candidateResumes.candidateId, input.candidateId),
          ),
        )
        .limit(1);

      if (!target) {
        return { status: 'not_found' };
      }

      // Clear any current flag first to satisfy the partial unique index.
      await tx
        .update(candidateResumes)
        .set({ isCurrent: false, updatedAt: input.now })
        .where(
          and(
            eq(candidateResumes.candidateId, input.candidateId),
            eq(candidateResumes.isCurrent, true),
          ),
        );

      await tx
        .delete(candidateResumes)
        .where(
          and(
            eq(candidateResumes.id, target.id),
            eq(candidateResumes.candidateId, input.candidateId),
          ),
        );

      // Replacing makes the new file the only current resume.
      const [created] = await tx
        .insert(candidateResumes)
        .values({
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
        })
        .returning();

      if (!created) {
        throw new Error('PostgreSQL insert did not return a replacement resume record');
      }

      return { status: 'replaced', resume: created, previousResume: target };
    });
  }

  public async setCurrent(resumeId: string, candidateId: string): Promise<ResumeRecord | null> {
    return this.db.transaction(async (tx) => {
      await tx.select({ id: users.id }).from(users).where(eq(users.id, candidateId)).for('update');

      const [target] = await tx
        .select()
        .from(candidateResumes)
        .where(
          and(eq(candidateResumes.id, resumeId), eq(candidateResumes.candidateId, candidateId)),
        )
        .limit(1);

      if (!target) {
        return null;
      }

      await tx
        .update(candidateResumes)
        .set({ isCurrent: false })
        .where(
          and(eq(candidateResumes.candidateId, candidateId), eq(candidateResumes.isCurrent, true)),
        );

      const [updated] = await tx
        .update(candidateResumes)
        .set({ isCurrent: true })
        .where(
          and(eq(candidateResumes.id, resumeId), eq(candidateResumes.candidateId, candidateId)),
        )
        .returning();

      return updated ?? null;
    });
  }

  public async deleteByIdAndCandidate(
    resumeId: string,
    candidateId: string,
  ): Promise<DeleteResumeResult | null> {
    return this.db.transaction(async (tx) => {
      await tx.select({ id: users.id }).from(users).where(eq(users.id, candidateId)).for('update');

      const [deleted] = await tx
        .delete(candidateResumes)
        .where(
          and(eq(candidateResumes.id, resumeId), eq(candidateResumes.candidateId, candidateId)),
        )
        .returning();

      if (!deleted) {
        return null;
      }

      let promotedResume: ResumeRecord | null = null;
      if (deleted.isCurrent) {
        const [replacement] = await tx
          .select()
          .from(candidateResumes)
          .where(eq(candidateResumes.candidateId, candidateId))
          .orderBy(
            desc(candidateResumes.uploadedAt),
            desc(candidateResumes.createdAt),
            desc(candidateResumes.id),
          )
          .limit(1);

        if (replacement) {
          const [promoted] = await tx
            .update(candidateResumes)
            .set({ isCurrent: true, updatedAt: new Date() })
            .where(
              and(
                eq(candidateResumes.id, replacement.id),
                eq(candidateResumes.candidateId, candidateId),
              ),
            )
            .returning();
          promotedResume = promoted ?? null;
        }
      }

      return { deleted, promotedResume };
    });
  }
}
