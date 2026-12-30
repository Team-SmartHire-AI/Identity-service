CREATE TYPE "public"."resume_scan_status" AS ENUM('PENDING', 'CLEAN', 'INFECTED', 'FAILED');--> statement-breakpoint
CREATE TABLE "resumes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"original_filename" varchar(255) NOT NULL,
	"storage_key" varchar(512) NOT NULL,
	"mime_type" varchar(100) NOT NULL,
	"size_bytes" integer NOT NULL,
	"checksum_sha256" varchar(64) NOT NULL,
	"is_active" boolean DEFAULT false NOT NULL,
	"scan_status" "resume_scan_status" DEFAULT 'PENDING' NOT NULL,
	"uploaded_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "resumes" ADD CONSTRAINT "resumes_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "resumes_storage_key_unique" ON "resumes" USING btree ("storage_key");--> statement-breakpoint
CREATE UNIQUE INDEX "resumes_one_active_per_user_unique" ON "resumes" USING btree ("user_id") WHERE "resumes"."is_active" = true AND "resumes"."deleted_at" IS NULL;--> statement-breakpoint
CREATE INDEX "resumes_user_active_uploaded_idx" ON "resumes" USING btree ("user_id","deleted_at","uploaded_at");