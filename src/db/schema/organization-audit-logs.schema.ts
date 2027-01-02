import { index, jsonb, pgEnum, pgTable, timestamp, uuid, varchar } from 'drizzle-orm/pg-core';
import { ORGANIZATION_AUDIT_ACTIONS } from '../../constants/organization-rbac.constants';
import { organizationProfiles } from './organization-profiles.schema';
import { users } from './users.schema';

export const organizationAuditActionEnum = pgEnum(
  'organization_audit_action',
  ORGANIZATION_AUDIT_ACTIONS,
);

export const organizationAuditLogs = pgTable(
  'organization_audit_logs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizationProfiles.id, { onDelete: 'cascade' }),
    performedBy: uuid('performed_by').references(() => users.id, { onDelete: 'set null' }),
    targetType: varchar('target_type', { length: 64 }).notNull(),
    targetId: uuid('target_id').notNull(),
    action: organizationAuditActionEnum('action').notNull(),
    oldValues: jsonb('old_values').$type<Record<string, unknown> | null>(),
    newValues: jsonb('new_values').$type<Record<string, unknown> | null>(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('organization_audit_logs_org_created_idx').on(table.organizationId, table.createdAt),
    index('organization_audit_logs_org_target_idx').on(
      table.organizationId,
      table.targetType,
      table.targetId,
    ),
  ],
);

export type OrganizationAuditLogRecord = typeof organizationAuditLogs.$inferSelect;
export type NewOrganizationAuditLogRecord = typeof organizationAuditLogs.$inferInsert;
