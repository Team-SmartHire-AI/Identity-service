import { index, pgTable, timestamp, uniqueIndex, uuid, varchar } from 'drizzle-orm/pg-core';

export const oauthStates = pgTable(
  'oauth_states',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    provider: varchar('provider', { length: 50 }).notNull(),
    stateHash: varchar('state_hash', { length: 255 }).notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    consumedAt: timestamp('consumed_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('oauth_states_provider_state_hash_unique').on(table.provider, table.stateHash),
    index('oauth_states_expires_at_idx').on(table.expiresAt),
  ],
);

export type OAuthStateDbRecord = typeof oauthStates.$inferSelect;
export type NewOAuthStateDbRecord = typeof oauthStates.$inferInsert;
