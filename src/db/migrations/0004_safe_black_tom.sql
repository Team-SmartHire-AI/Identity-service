CREATE TYPE "public"."otp_purpose" AS ENUM('EMAIL_VERIFICATION', 'PASSWORD_RESET');--> statement-breakpoint
DROP INDEX "email_otps_user_created_idx";--> statement-breakpoint
ALTER TABLE "email_otps" ADD COLUMN "purpose" "otp_purpose" DEFAULT 'EMAIL_VERIFICATION' NOT NULL;--> statement-breakpoint
CREATE INDEX "email_otps_user_created_idx" ON "email_otps" USING btree ("user_id","purpose","created_at");