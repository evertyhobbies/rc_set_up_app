ALTER TABLE "practice_sessions" ADD COLUMN IF NOT EXISTS "kind" text DEFAULT 'practice' NOT NULL;
--> statement-breakpoint
ALTER TABLE "practice_sessions" ADD COLUMN IF NOT EXISTS "event_id" text;
--> statement-breakpoint
ALTER TABLE "practice_sessions" ADD COLUMN IF NOT EXISTS "seq" integer;
--> statement-breakpoint
ALTER TABLE "practice_sessions" ADD COLUMN IF NOT EXISTS "label" text;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "practice_sessions_event_idx" ON "practice_sessions" ("event_id") WHERE "kind" = 'race';
