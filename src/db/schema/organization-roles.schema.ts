import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  pgEnum,
  pgTable,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import { ORGANIZATION_SYSTEM_ROLE_KEYS } from '../../constants/organization-rbac.constants';
import { organizationProfiles } from './organization-profiles.schema';
import { users } from './users.schema';

export const organizationSystemRoleKeyEnum = pgEnum(
  'organization_system_role_key',
  ORGANIZATION_SYSTEM_ROLE_KEYS,
);

export const organizationRoles = pgTable(
  'organization_roles',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizationProfiles.id, { onDelete: 'cascade' }),
    name: varchar('name', { length: 100 }).notNull(),
    normalizedName: varchar('normalized_name', { length: 100 }).notNull(),
    description: varchar('description', { length: 500 }),
    systemRoleKey: organizationSystemRoleKeyEnum('system_role_key'),
    isSystem: boolean('is_system').default(false).notNull(),
    createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .defaultNow()
      .notNull()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    uniqueIndex('organization_roles_org_normalized_name_uidx').on(
      table.organizationId,
      table.normalizedName,
    ),
    unique('organization_roles_org_id_id_unique').on(table.organizationId, table.id),
    uniqueIndex('organization_roles_org_system_key_uidx')
      .on(table.organizationId, table.systemRoleKey)
      .where(sql`${table.systemRoleKey} IS NOT NULL`),
    index('organization_roles_org_idx').on(table.organizationId),
    check(
      'organization_roles_system_consistency_chk',
      sql`(${table.isSystem} = true AND ${table.systemRoleKey} IS NOT NULL) OR (${table.isSystem} = false AND ${table.systemRoleKey} IS NULL)`,
    ),
  ],
);

export type OrganizationRoleRecord = typeof organizationRoles.$inferSelect;
export type NewOrganizationRoleRecord = typeof organizationRoles.$inferInsert;
