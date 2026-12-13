-- Racers' chassis documents stay theirs ('private') until they suggest one for everyone ('pending'); a declined one
-- goes back to private with the admin's note. Racers can also suggest their own chassis for the shared catalog.
ALTER TABLE "model_files" ADD COLUMN IF NOT EXISTS "review_note" text;
--> statement-breakpoint
ALTER TABLE "car_models" ADD COLUMN IF NOT EXISTS "submitted_at" timestamp;
--> statement-breakpoint
ALTER TABLE "car_models" ADD COLUMN IF NOT EXISTS "review_note" text;
