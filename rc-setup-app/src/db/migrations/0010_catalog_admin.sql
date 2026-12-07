-- Catalog lists: names unique per owner (system list, or each racer's private
-- additions) instead of globally, so racers can add their own without clashing.
ALTER TABLE "car_types" DROP CONSTRAINT IF EXISTS "car_types_name_unique";
--> statement-breakpoint
ALTER TABLE "manufacturers" DROP CONSTRAINT IF EXISTS "manufacturers_name_unique";
--> statement-breakpoint
ALTER TABLE "scales" DROP CONSTRAINT IF EXISTS "scales_label_unique";
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "car_types_owner_name_uq" ON "car_types" (coalesce("owner_id"::text, ''), lower("name"));
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "manufacturers_owner_name_uq" ON "manufacturers" (coalesce("owner_id"::text, ''), lower("name"));
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "scales_owner_label_uq" ON "scales" (coalesce("owner_id"::text, ''), lower("label"));
--> statement-breakpoint
-- Manufacturer's website (downloads, setup sheets) and a display order
ALTER TABLE "manufacturers" ADD COLUMN IF NOT EXISTS "website" text;
--> statement-breakpoint
ALTER TABLE "manufacturers" ADD COLUMN IF NOT EXISTS "sort_order" integer DEFAULT 100 NOT NULL;
--> statement-breakpoint
UPDATE "manufacturers" SET "website" = 'https://teamxray.com' WHERE "name" = 'Xray' AND "website" IS NULL AND "owner_id" IS NULL;
