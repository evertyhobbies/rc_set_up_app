-- A racer's own version of a chassis's sheet and Summary layout (a copy of the default they can change)
ALTER TABLE "setup_templates" ADD COLUMN IF NOT EXISTS "personal" boolean DEFAULT false NOT NULL;
--> statement-breakpoint
ALTER TABLE "setup_templates" ADD COLUMN IF NOT EXISTS "based_on" uuid;
--> statement-breakpoint
ALTER TABLE "setup_templates" ADD COLUMN IF NOT EXISTS "based_on_hash" text;
--> statement-breakpoint
ALTER TABLE "setup_templates" ADD COLUMN IF NOT EXISTS "retired_at" timestamp;
