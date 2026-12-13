-- Racers can suggest one of their own catalog parts for everyone's list; an admin approves, merges or declines it
ALTER TABLE "catalog_parts" ADD COLUMN IF NOT EXISTS "submitted_at" timestamp;
--> statement-breakpoint
ALTER TABLE "catalog_parts" ADD COLUMN IF NOT EXISTS "review_note" text;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "catalog_parts_submitted" ON "catalog_parts" ("submitted_at") WHERE "submitted_at" IS NOT NULL;
