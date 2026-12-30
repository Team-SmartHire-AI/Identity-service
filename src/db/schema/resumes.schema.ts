import { sql } from 'drizzle-orm';
import {
  bigint,
  boolean,
  index,
  pgEnum,
  pgTable,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import { users } from './users.schema.js';

export const resumeScanStatusEnum = pgEnum('resume_scan_status', [
  'PENDING',
  'CLEAN',
  'INFECTED',
  'FAILED',
]);

export const candidateResumes = pgTable(
  'candidate_resumes',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    candidateId: uuid('candidate_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    // Sanitized display name only — NEVER used as a filesystem/S3 path
    fileName: varchar('file_name', { length: 255 }).notNull(),
    // Internal server-generated storage path/key (not a public URL)
    fileUrl: varchar('file_url', { length: 512 }).notNull(),
    fileSize: bigint('file_size', { mode: 'number' }).notNull(),
    // Verified MIME type (checked via magic bytes, not just header)
    mimeType: varchar('mime_type', { length: 100 }).notNull(),
    // SHA-256 checksum for integrity verification & auditing
    checksumSha256: varchar('checksum_sha256', { length: 64 }).notNull(),
    // Only ONE current resume per candidate (enforced by partial unique index below)
    isCurrent: boolean('is_current').default(false).notNull(),
    scanStatus: resumeScanStatusEnum('scan_status').default('PENDING').notNull(),
    uploadedAt: timestamp('uploaded_at', { withTimezone: true }).defaultNow().notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .defaultNow()
      .notNull()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    uniqueIndex('candidate_resumes_file_url_unique').on(table.fileUrl),
    // Guarantees at the DB level that a candidate can never have 2 current resumes
    uniqueIndex('candidate_resumes_one_current_per_candidate_unique')
      .on(table.candidateId)
      .where(sql`${table.isCurrent} = true`),
    // Fast lookups for listing & enforcing max 5 resumes per candidate
    index('candidate_resumes_candidate_uploaded_idx').on(table.candidateId, table.uploadedAt),
  ],
);

export type CandidateResumeDbRecord = typeof candidateResumes.$inferSelect;
export type NewCandidateResumeDbRecord = typeof candidateResumes.$inferInsert;
