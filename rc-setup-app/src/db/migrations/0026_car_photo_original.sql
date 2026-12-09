-- Keep the full photo next to the card crop, so it can be cropped again later
ALTER TABLE "car_photos" ADD COLUMN IF NOT EXISTS "original" text;
--> statement-breakpoint
ALTER TABLE "car_photos" ADD COLUMN IF NOT EXISTS "original_type" text;
