import { integer, pgEnum, pgTable, timestamp, uuid, varchar } from 'drizzle-orm/pg-core';

export const userStatusEnum = pgEnum('user_status', [
  'ACTIVE',
  'UNVERIFIED',
  'SUSPENDED',
  'INVITED',
]);

export const userRoleEnum = pgEnum('user_role', ['CANDIDATE', 'RECRUITER', 'ADMIN']);

export const users = pgTable('users', {
  id: uuid('id').defaultRandom().primaryKey(),
  name: varchar('name', { length: 255 }).notNull(),
  email: varchar('email', { length: 255 }).notNull().unique(),
  googleSubject: varchar('google_subject', { length: 255 }).unique(),
  githubId: varchar('github_id', { length: 255 }).unique(),
  password: varchar('password', { length: 255 }).notNull(),
  role: userRoleEnum('role').default('CANDIDATE').notNull(),
  status: userStatusEnum('status').default('UNVERIFIED').notNull(),
  tokenVersion: integer('token_version').default(1).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true })
    .defaultNow()
    .notNull()
    .$onUpdate(() => new Date()),
});

export type UserRecord = typeof users.$inferSelect;
export type NewUserRecord = typeof users.$inferInsert;
