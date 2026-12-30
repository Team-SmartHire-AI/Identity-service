ALTER TABLE "resumes" RENAME TO "candidate_resumes";--> statement-breakpoint
ALTER TABLE "candidate_resumes" RENAME COLUMN "user_id" TO "candidate_id";--> statement-breakpoint
ALTER TABLE "candidate_resumes" RENAME COLUMN "original_filename" TO "file_name";--> statement-breakpoint
ALTER TABLE "candidate_resumes" RENAME COLUMN "storage_key" TO "file_url";--> statement-breakpoint
ALTER TABLE "candidate_resumes" RENAME COLUMN "size_bytes" TO "file_size";--> statement-breakpoint
ALTER TABLE "candidate_resumes" RENAME COLUMN "is_active" TO "is_current";--> statement-breakpoint
ALTER TABLE "candidate_resumes" DROP CONSTRAINT "resumes_user_id_users_id_fk";
--> statement-breakpoint
DROP INDEX "resumes_storage_key_unique";--> statement-breakpoint
DROP INDEX "resumes_one_active_per_user_unique";--> statement-breakpoint
DROP INDEX "resumes_user_active_uploaded_idx";--> statement-breakpoint
ALTER TABLE "candidate_resumes" ADD CONSTRAINT "candidate_resumes_candidate_id_users_id_fk" FOREIGN KEY ("candidate_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "candidate_resumes_file_url_unique" ON "candidate_resumes" USING btree ("file_url");--> statement-breakpoint
CREATE UNIQUE INDEX "candidate_resumes_one_current_per_candidate_unique" ON "candidate_resumes" USING btree ("candidate_id") WHERE "candidate_resumes"."is_current" = true;--> statement-breakpoint
CREATE INDEX "candidate_resumes_candidate_uploaded_idx" ON "candidate_resumes" USING btree ("candidate_id","uploaded_at");--> statement-breakpoint
ALTER TABLE "candidate_resumes" DROP COLUMN "deleted_at";--> statement-breakpoint
ALTER TABLE "candidate_resumes" ALTER COLUMN "file_size" SET DATA TYPE bigint;
