import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  date,
  index,
  pgTable,
  timestamp,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import { users } from './users.schema.js';

export const candidateExperiences = pgTable(
  'candidate_experiences',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    companyName: varchar('company_name', { length: 120 }).notNull(),
    jobRole: varchar('job_role', { length: 120 }).notNull(),
    startDate: date('start_date', { mode: 'string' }).notNull(),
    endDate: date('end_date', { mode: 'string' }),
    isCurrent: boolean('is_current').default(false).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .defaultNow()
      .notNull()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    index('candidate_experiences_user_id_idx').on(table.userId),
    check(
      'candidate_experiences_date_range_check',
      sql`(${table.isCurrent} = true AND ${table.endDate} IS NULL) OR (${table.isCurrent} = false AND ${table.endDate} IS NOT NULL AND ${table.endDate} >= ${table.startDate})`,
    ),
  ],
);

export type CandidateExperienceRecord = typeof candidateExperiences.$inferSelect;
export type NewCandidateExperienceRecord = typeof candidateExperiences.$inferInsert;
