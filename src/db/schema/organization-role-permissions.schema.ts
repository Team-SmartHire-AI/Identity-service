import { index, pgTable, primaryKey, timestamp, uuid } from 'drizzle-orm/pg-core';
import { organizationRoles } from './organization-roles.schema';
import { permissions } from './permissions.schema';

export const organizationRolePermissions = pgTable(
  'organization_role_permissions',
  {
    roleId: uuid('role_id')
      .notNull()
      .references(() => organizationRoles.id, { onDelete: 'cascade' }),
    permissionId: uuid('permission_id')
      .notNull()
      .references(() => permissions.id, { onDelete: 'restrict' }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.roleId, table.permissionId] }),
    index('organization_role_permissions_permission_idx').on(table.permissionId),
  ],
);

export type OrganizationRolePermissionRecord = typeof organizationRolePermissions.$inferSelect;
export type NewOrganizationRolePermissionRecord = typeof organizationRolePermissions.$inferInsert;
