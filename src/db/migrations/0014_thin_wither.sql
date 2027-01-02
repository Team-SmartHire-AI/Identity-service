CREATE TABLE "candidate_educations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"institute" varchar(120) NOT NULL,
	"course" varchar(120) NOT NULL,
	"start_date" date NOT NULL,
	"end_date" date,
	"is_current" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "candidate_educations_date_range_check" CHECK (("candidate_educations"."is_current" = true AND "candidate_educations"."end_date" IS NULL) OR ("candidate_educations"."is_current" = false AND "candidate_educations"."end_date" IS NOT NULL AND "candidate_educations"."end_date" >= "candidate_educations"."start_date"))
);
--> statement-breakpoint
CREATE TABLE "candidate_experiences" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"company_name" varchar(120) NOT NULL,
	"job_role" varchar(120) NOT NULL,
	"start_date" date NOT NULL,
	"end_date" date,
	"is_current" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "candidate_experiences_date_range_check" CHECK (("candidate_experiences"."is_current" = true AND "candidate_experiences"."end_date" IS NULL) OR ("candidate_experiences"."is_current" = false AND "candidate_experiences"."end_date" IS NOT NULL AND "candidate_experiences"."end_date" >= "candidate_experiences"."start_date"))
);
--> statement-breakpoint
ALTER TABLE "candidate_profiles" ADD COLUMN "skills" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "candidate_educations" ADD CONSTRAINT "candidate_educations_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "candidate_experiences" ADD CONSTRAINT "candidate_experiences_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "candidate_educations_user_id_idx" ON "candidate_educations" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "candidate_experiences_user_id_idx" ON "candidate_experiences" USING btree ("user_id");