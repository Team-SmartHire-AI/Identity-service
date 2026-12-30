import {
  index,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import { users } from './users.schema.js';

export const organizationStatusEnum = pgEnum('organization_status', [
  'PENDING',
  'VERIFIED',
  'REJECTED',
  'SUSPENDED',
]);

export const organizations = pgTable(
  'organizations',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    name: varchar('name', { length: 255 }).notNull(),
    contactEmail: varchar('contact_email', { length: 255 }).notNull(),
    domain: varchar('domain', { length: 255 }),
    website: varchar('website', { length: 500 }),
    description: text('description'),
    ownerId: uuid('owner_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    status: organizationStatusEnum('status').default('PENDING').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .defaultNow()
      .notNull()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    uniqueIndex('organizations_contact_email_unique').on(table.contactEmail),
    index('organizations_owner_id_idx').on(table.ownerId),
    index('organizations_status_idx').on(table.status),
    index('organizations_created_at_idx').on(table.createdAt),
  ],
);

export type OrganizationDbRecord = typeof organizations.$inferSelect;
export type NewOrganizationDbRecord = typeof organizations.$inferInsert;
