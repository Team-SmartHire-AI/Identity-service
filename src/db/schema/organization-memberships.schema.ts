import {
  foreignKey,
  index,
  pgEnum,
  pgTable,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { ORGANIZATION_MEMBERSHIP_STATUSES } from '../../constants/organization-rbac.constants';
import { organizationProfiles } from './organization-profiles.schema';
import { organizationRoles } from './organization-roles.schema';
import { users } from './users.schema';

export const organizationMembershipStatusEnum = pgEnum(
  'organization_membership_status',
  ORGANIZATION_MEMBERSHIP_STATUSES,
);

export const organizationMemberships = pgTable(
  'organization_memberships',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizationProfiles.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    roleId: uuid('role_id').notNull(),
    status: organizationMembershipStatusEnum('status').default('ACTIVE').notNull(),
    joinedAt: timestamp('joined_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .defaultNow()
      .notNull()
      .$onUpdate(() => new Date()),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    revokedBy: uuid('revoked_by').references(() => users.id, { onDelete: 'set null' }),
  },
  (table) => [
    uniqueIndex('organization_memberships_org_user_uidx').on(table.organizationId, table.userId),
    index('organization_memberships_org_status_idx').on(table.organizationId, table.status),
    index('organization_memberships_org_role_idx').on(table.organizationId, table.roleId),
    index('organization_memberships_user_idx').on(table.userId),
    foreignKey({
      name: 'organization_memberships_org_role_fk',
      columns: [table.organizationId, table.roleId],
      foreignColumns: [organizationRoles.organizationId, organizationRoles.id],
    }).onDelete('restrict'),
  ],
);

export type OrganizationMembershipRecord = typeof organizationMemberships.$inferSelect;
export type NewOrganizationMembershipRecord = typeof organizationMemberships.$inferInsert;
