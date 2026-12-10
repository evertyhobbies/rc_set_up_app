-- Racers can add files, links and setup sheets to shared chassis; an admin approves them before everyone sees them
ALTER TABLE "model_files" ADD COLUMN IF NOT EXISTS "status" text DEFAULT 'approved' NOT NULL;
--> statement-breakpoint
ALTER TABLE "model_files" ADD COLUMN IF NOT EXISTS "submitted_by" uuid;
