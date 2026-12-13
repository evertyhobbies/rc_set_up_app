-- Summary drawings become a library the admin maintains; each chassis picks one (or borrows its family's)
CREATE TABLE IF NOT EXISTS "summary_drawings" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "name" text NOT NULL,
  "image" text NOT NULL,
  "content_type" text NOT NULL,
  "width" integer NOT NULL,
  "height" integer NOT NULL,
  "style" text NOT NULL DEFAULT 'line',
  "front_axle" real NOT NULL DEFAULT 0.23,
  "rear_axle" real NOT NULL DEFAULT 0.8,
  "source_model_id" uuid UNIQUE,
  "created_at" timestamp NOT NULL DEFAULT now(),
  "updated_at" timestamp NOT NULL DEFAULT now()
);
--> statement-breakpoint
ALTER TABLE "car_models" ADD COLUMN IF NOT EXISTS "drawing_id" uuid REFERENCES "summary_drawings"("id") ON DELETE SET NULL;
--> statement-breakpoint
-- Drawings already uploaded to a chassis move into the library, and that chassis keeps using it
INSERT INTO "summary_drawings" ("name", "image", "content_type", "width", "height", "style", "front_axle", "rear_axle", "source_model_id", "updated_at")
SELECT m.manufacturer || ' ' || m.name, d.image, d.content_type, d.width, d.height, d.style, d.front_axle, d.rear_axle, d.car_model_id, d.updated_at
  FROM "model_drawings" d JOIN "car_models" m ON m.id = d.car_model_id
 WHERE NOT EXISTS (SELECT 1 FROM "summary_drawings" s WHERE s.source_model_id = d.car_model_id);
--> statement-breakpoint
UPDATE "car_models" m SET "drawing_id" = s.id
  FROM "summary_drawings" s
 WHERE s.source_model_id = m.id AND m.drawing_id IS NULL;
