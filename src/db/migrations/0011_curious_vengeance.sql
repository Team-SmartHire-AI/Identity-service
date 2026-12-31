CREATE TABLE "organization_profiles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"name" varchar(255) NOT NULL,
	"short_description" varchar(500) NOT NULL,
	"about" text NOT NULL,
	"location" varchar(255) NOT NULL,
	"industry" varchar(255) NOT NULL,
	"employee_count" integer,
	"website_url" varchar(500),
	"tags" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"logo_url" varchar(1024),
	"banner_url" varchar(1024),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "organization_profiles_user_id_unique" UNIQUE("user_id")
);
--> statement-breakpoint
ALTER TABLE "organization_profiles" ADD CONSTRAINT "organization_profiles_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;