ALTER TABLE "users" ADD COLUMN "otp_hash" varchar(255);--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "otp_expires_at" timestamp with time zone;