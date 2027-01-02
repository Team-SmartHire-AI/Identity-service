CREATE TYPE "public"."organization_audit_action" AS ENUM('ORGANIZATION_ROLE_CREATED', 'ORGANIZATION_ROLE_UPDATED', 'ORGANIZATION_ROLE_DELETED', 'MEMBER_ROLE_UPDATED', 'MEMBER_ACCESS_REVOKED');--> statement-breakpoint
CREATE TYPE "public"."organization_membership_status" AS ENUM('ACTIVE', 'REVOKED');--> statement-breakpoint
CREATE TYPE "public"."organization_system_role_key" AS ENUM('OWNER', 'MANAGER', 'RECRUITER');--> statement-breakpoint
CREATE TABLE "organization_audit_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"performed_by" uuid,
	"target_type" varchar(64) NOT NULL,
	"target_id" uuid NOT NULL,
	"action" "organization_audit_action" NOT NULL,
	"old_values" jsonb,
	"new_values" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "organization_memberships" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"role_id" uuid NOT NULL,
	"status" "organization_membership_status" DEFAULT 'ACTIVE' NOT NULL,
	"joined_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"revoked_at" timestamp with time zone,
	"revoked_by" uuid
);
--> statement-breakpoint
CREATE TABLE "organization_role_permissions" (
	"role_id" uuid NOT NULL,
	"permission_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "organization_role_permissions_role_id_permission_id_pk" PRIMARY KEY("role_id","permission_id")
);
--> statement-breakpoint
CREATE TABLE "organization_roles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"name" varchar(100) NOT NULL,
	"normalized_name" varchar(100) NOT NULL,
	"description" varchar(500),
	"system_role_key" "organization_system_role_key",
	"is_system" boolean DEFAULT false NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "organization_roles_system_consistency_chk" CHECK (("organization_roles"."is_system" = true AND "organization_roles"."system_role_key" IS NOT NULL) OR ("organization_roles"."is_system" = false AND "organization_roles"."system_role_key" IS NULL))
);
--> statement-breakpoint
CREATE TABLE "permissions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" varchar(100) NOT NULL,
	"resource" varchar(100) NOT NULL,
	"action" varchar(100) NOT NULL,
	"description" varchar(500),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "permissions_code_unique" UNIQUE("code")
);
--> statement-breakpoint
ALTER TABLE "organization_audit_logs" ADD CONSTRAINT "organization_audit_logs_organization_id_organization_profiles_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization_profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "organization_audit_logs" ADD CONSTRAINT "organization_audit_logs_performed_by_users_id_fk" FOREIGN KEY ("performed_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "organization_memberships" ADD CONSTRAINT "organization_memberships_organization_id_organization_profiles_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization_profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "organization_memberships" ADD CONSTRAINT "organization_memberships_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "organization_memberships" ADD CONSTRAINT "organization_memberships_revoked_by_users_id_fk" FOREIGN KEY ("revoked_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "organization_roles" ADD CONSTRAINT "organization_roles_org_id_id_unique" UNIQUE("organization_id","id");--> statement-breakpoint
ALTER TABLE "organization_memberships" ADD CONSTRAINT "organization_memberships_org_role_fk" FOREIGN KEY ("organization_id","role_id") REFERENCES "public"."organization_roles"("organization_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "organization_role_permissions" ADD CONSTRAINT "organization_role_permissions_role_id_organization_roles_id_fk" FOREIGN KEY ("role_id") REFERENCES "public"."organization_roles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "organization_role_permissions" ADD CONSTRAINT "organization_role_permissions_permission_id_permissions_id_fk" FOREIGN KEY ("permission_id") REFERENCES "public"."permissions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "organization_roles" ADD CONSTRAINT "organization_roles_organization_id_organization_profiles_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization_profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "organization_roles" ADD CONSTRAINT "organization_roles_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "organization_audit_logs_org_created_idx" ON "organization_audit_logs" USING btree ("organization_id","created_at");--> statement-breakpoint
CREATE INDEX "organization_audit_logs_org_target_idx" ON "organization_audit_logs" USING btree ("organization_id","target_type","target_id");--> statement-breakpoint
CREATE UNIQUE INDEX "organization_memberships_org_user_uidx" ON "organization_memberships" USING btree ("organization_id","user_id");--> statement-breakpoint
CREATE INDEX "organization_memberships_org_status_idx" ON "organization_memberships" USING btree ("organization_id","status");--> statement-breakpoint
CREATE INDEX "organization_memberships_org_role_idx" ON "organization_memberships" USING btree ("organization_id","role_id");--> statement-breakpoint
CREATE INDEX "organization_memberships_user_idx" ON "organization_memberships" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "organization_role_permissions_permission_idx" ON "organization_role_permissions" USING btree ("permission_id");--> statement-breakpoint
CREATE UNIQUE INDEX "organization_roles_org_normalized_name_uidx" ON "organization_roles" USING btree ("organization_id","normalized_name");--> statement-breakpoint
CREATE UNIQUE INDEX "organization_roles_org_system_key_uidx" ON "organization_roles" USING btree ("organization_id","system_role_key") WHERE "organization_roles"."system_role_key" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "organization_roles_org_idx" ON "organization_roles" USING btree ("organization_id");
--> statement-breakpoint
INSERT INTO "permissions" ("code", "resource", "action", "description") VALUES
  ('organization:profile:view', 'organization:profile', 'view', 'View organization profile details'),
  ('organization:profile:update', 'organization:profile', 'update', 'Edit organization profile details'),
  ('organization:member:view', 'organization:member', 'view', 'View organization team members'),
  ('organization:member:role:update', 'organization:member', 'role:update', 'Update roles assigned to organization members'),
  ('organization:member:revoke', 'organization:member', 'revoke', 'Revoke access for organization members'),
  ('organization:role:view', 'organization:role', 'view', 'View organization roles and their permissions'),
  ('organization:role:create', 'organization:role', 'create', 'Create custom organization roles'),
  ('organization:role:update', 'organization:role', 'update', 'Update custom organization roles and permissions'),
  ('organization:role:delete', 'organization:role', 'delete', 'Delete unused custom organization roles'),
  ('organization:invitation:view', 'organization:invitation', 'view', 'View organization invitations'),
  ('organization:invitation:create', 'organization:invitation', 'create', 'Invite new members to the organization'),
  ('organization:invitation:resend', 'organization:invitation', 'resend', 'Resend pending organization invitations'),
  ('organization:invitation:revoke', 'organization:invitation', 'revoke', 'Revoke pending organization invitations'),
  ('job:view', 'job', 'view', 'View organization job postings'),
  ('job:create', 'job', 'create', 'Create new job postings'),
  ('job:update', 'job', 'update', 'Edit existing job postings'),
  ('job:close', 'job', 'close', 'Close active job postings'),
  ('application:view', 'application', 'view', 'View candidate applications'),
  ('application:manage', 'application', 'manage', 'Review and update candidate applications'),
  ('interview:view', 'interview', 'view', 'View scheduled interviews'),
  ('interview:create', 'interview', 'create', 'Schedule candidate interviews'),
  ('interview:update', 'interview', 'update', 'Reschedule or update interviews'),
  ('interview:cancel', 'interview', 'cancel', 'Cancel scheduled interviews')
ON CONFLICT ("code") DO NOTHING;
--> statement-breakpoint
INSERT INTO "organization_roles" ("organization_id", "name", "normalized_name", "description", "system_role_key", "is_system", "created_by")
SELECT op."id", 'Owner', 'owner', 'Full administrative control over the organization, roles, team, and hiring operations.', 'OWNER'::"organization_system_role_key", true, op."user_id"
FROM "organization_profiles" op
ON CONFLICT DO NOTHING;
--> statement-breakpoint
INSERT INTO "organization_roles" ("organization_id", "name", "normalized_name", "description", "system_role_key", "is_system", "created_by")
SELECT op."id", 'Manager', 'manager', 'Manages organization profile, team visibility, recruiter invitations, and hiring workflows.', 'MANAGER'::"organization_system_role_key", true, op."user_id"
FROM "organization_profiles" op
ON CONFLICT DO NOTHING;
--> statement-breakpoint
INSERT INTO "organization_roles" ("organization_id", "name", "normalized_name", "description", "system_role_key", "is_system", "created_by")
SELECT op."id", 'Recruiter', 'recruiter', 'Accesses organization profile and performs permitted recruitment operations.', 'RECRUITER'::"organization_system_role_key", true, op."user_id"
FROM "organization_profiles" op
ON CONFLICT DO NOTHING;
--> statement-breakpoint
INSERT INTO "organization_role_permissions" ("role_id", "permission_id")
SELECT r."id", p."id"
FROM "organization_roles" r
CROSS JOIN "permissions" p
WHERE r."system_role_key" = 'OWNER'
ON CONFLICT ("role_id", "permission_id") DO NOTHING;
--> statement-breakpoint
INSERT INTO "organization_role_permissions" ("role_id", "permission_id")
SELECT r."id", p."id"
FROM "organization_roles" r
JOIN "permissions" p ON p."code" IN (
  'organization:profile:view',
  'organization:profile:update',
  'organization:member:view',
  'organization:role:view',
  'organization:invitation:view',
  'organization:invitation:create',
  'organization:invitation:resend',
  'organization:invitation:revoke',
  'job:view',
  'job:create',
  'job:update',
  'job:close',
  'application:view',
  'application:manage',
  'interview:view',
  'interview:create',
  'interview:update',
  'interview:cancel'
)
WHERE r."system_role_key" = 'MANAGER'
ON CONFLICT ("role_id", "permission_id") DO NOTHING;
--> statement-breakpoint
INSERT INTO "organization_role_permissions" ("role_id", "permission_id")
SELECT r."id", p."id"
FROM "organization_roles" r
JOIN "permissions" p ON p."code" IN (
  'organization:profile:view',
  'job:view',
  'job:create',
  'job:update',
  'application:view',
  'application:manage',
  'interview:view',
  'interview:create',
  'interview:update'
)
WHERE r."system_role_key" = 'RECRUITER'
ON CONFLICT ("role_id", "permission_id") DO NOTHING;
--> statement-breakpoint
INSERT INTO "organization_memberships" ("organization_id", "user_id", "role_id", "status")
SELECT op."id", op."user_id", r."id", 'ACTIVE'::"organization_membership_status"
FROM "organization_profiles" op
JOIN "organization_roles" r
  ON r."organization_id" = op."id"
 AND r."system_role_key" = 'OWNER'
ON CONFLICT ("organization_id", "user_id") DO NOTHING;