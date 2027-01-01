CREATE TYPE "public"."resume_scan_status" AS ENUM('PENDING', 'CLEAN', 'INFECTED', 'FAILED');--> statement-breakpoint
CREATE TABLE "candidate_resumes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"candidate_id" uuid NOT NULL,
	"file_name" varchar(255) NOT NULL,
	"file_url" varchar(512) NOT NULL,
	"file_size" bigint NOT NULL,
	"mime_type" varchar(100) NOT NULL,
	"checksum_sha256" varchar(64) NOT NULL,
	"is_current" boolean DEFAULT false NOT NULL,
	"scan_status" "resume_scan_status" DEFAULT 'PENDING' NOT NULL,
	"uploaded_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "candidate_resumes" ADD CONSTRAINT "candidate_resumes_candidate_id_users_id_fk" FOREIGN KEY ("candidate_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "candidate_resumes_file_url_unique" ON "candidate_resumes" USING btree ("file_url");--> statement-breakpoint
CREATE UNIQUE INDEX "candidate_resumes_one_current_per_candidate_unique" ON "candidate_resumes" USING btree ("candidate_id") WHERE "candidate_resumes"."is_current" = true;--> statement-breakpoint
CREATE INDEX "candidate_resumes_candidate_uploaded_idx" ON "candidate_resumes" USING btree ("candidate_id","uploaded_at");