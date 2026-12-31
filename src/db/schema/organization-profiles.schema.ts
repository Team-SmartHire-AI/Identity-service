import { integer, jsonb, pgTable, text, timestamp, uuid, varchar } from 'drizzle-orm/pg-core';
import { users } from './users.schema.ts';

export const organizationProfiles = pgTable('organization_profiles', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id')
    .notNull()
    .unique()
    .references(() => users.id, { onDelete: 'cascade' }),
  name: varchar('name', { length: 255 }).notNull(),
  shortDescription: varchar('short_description', { length: 500 }).notNull(),
  about: text('about').notNull(),
  location: varchar('location', { length: 255 }).notNull(),
  industry: varchar('industry', { length: 255 }).notNull(),
  employeeCount: integer('employee_count'),
  websiteUrl: varchar('website_url', { length: 500 }),
  tags: jsonb('tags').$type<string[]>().default([]).notNull(),
  logoUrl: varchar('logo_url', { length: 1024 }),
  bannerUrl: varchar('banner_url', { length: 1024 }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true })
    .defaultNow()
    .notNull()
    .$onUpdate(() => new Date()),
});

export type OrganizationProfileRecord = typeof organizationProfiles.$inferSelect;
export type NewOrganizationProfileRecord = typeof organizationProfiles.$inferInsert;
