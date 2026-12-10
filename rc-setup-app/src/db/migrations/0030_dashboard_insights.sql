-- Racer Dashboard insights: the joined date range per racer, and each practice day's class field (fast/avg per driver)
ALTER TABLE "racer_settings" ADD COLUMN IF NOT EXISTS "join_from" text;
--> statement-breakpoint
ALTER TABLE "racer_settings" ADD COLUMN IF NOT EXISTS "join_to" text;
--> statement-breakpoint
ALTER TABLE "practice_days" ADD COLUMN IF NOT EXISTS "class_field" jsonb;
