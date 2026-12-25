CREATE TYPE "public"."user_role" AS ENUM('CANDIDATE', 'RECRUITER', 'ADMIN');--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "role" "user_role" DEFAULT 'CANDIDATE' NOT NULL;