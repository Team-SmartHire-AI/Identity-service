import { index, integer, pgEnum, pgTable, timestamp, uuid, varchar } from 'drizzle-orm/pg-core';
import { users } from './users.schema.js';

export const otpPurposeEnum = pgEnum('otp_purpose', ['EMAIL_VERIFICATION', 'PASSWORD_RESET']);

export const emailOtps = pgTable(
  'email_otps',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    purpose: otpPurposeEnum('purpose').default('EMAIL_VERIFICATION').notNull(),
    otpHash: varchar('otp_hash', { length: 255 }).notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    attempts: integer('attempts').default(0).notNull(),
    consumedAt: timestamp('consumed_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .defaultNow()
      .notNull()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    index('email_otps_user_created_idx').on(table.userId, table.purpose, table.createdAt),
    index('email_otps_expires_at_idx').on(table.expiresAt),
  ],
);

export type EmailOtpDbRecord = typeof emailOtps.$inferSelect;
export type NewEmailOtpDbRecord = typeof emailOtps.$inferInsert;
