import { date, jsonb, pgTable, text, timestamp, uuid, varchar } from 'drizzle-orm/pg-core';
import { users } from './users.schema.js';

export const candidateProfiles = pgTable('candidate_profiles', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id')
    .notNull()
    .unique()
    .references(() => users.id, { onDelete: 'cascade' }),
  headline: varchar('headline', { length: 120 }),
  phone: varchar('phone', { length: 15 }),
  location: varchar('location', { length: 120 }),
  dateOfBirth: date('date_of_birth', { mode: 'string' }),
  portfolioUrl: varchar('portfolio_url', { length: 300 }),
  linkedinUrl: varchar('linkedin_url', { length: 300 }),
  githubUrl: varchar('github_url', { length: 300 }),
  about: text('about'),
  skills: jsonb('skills').$type<string[]>().default([]).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true })
    .defaultNow()
    .notNull()
    .$onUpdate(() => new Date()),
});

export type CandidateProfileRecord = typeof candidateProfiles.$inferSelect;
export type NewCandidateProfileRecord = typeof candidateProfiles.$inferInsert;
