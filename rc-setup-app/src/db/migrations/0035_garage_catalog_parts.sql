-- Garage cars pick their motor and ESC from the parts catalog (everyone's entries + the racer's own), not My Parts
ALTER TABLE "garage_cars" ADD COLUMN IF NOT EXISTS "motor_catalog_id" uuid REFERENCES "catalog_parts"("id") ON DELETE SET NULL;
--> statement-breakpoint
ALTER TABLE "garage_cars" ADD COLUMN IF NOT EXISTS "esc_catalog_id" uuid REFERENCES "catalog_parts"("id") ON DELETE SET NULL;
--> statement-breakpoint
-- A My Parts motor/ESC already on a car that the catalog doesn't have becomes the racer's own catalog entry
INSERT INTO "catalog_parts" ("category", "brand", "name", "details", "notes", "owner_id", "sort_order")
SELECT DISTINCT ON (p.category, lower(coalesce(p.brand, '')), lower(p.name), coalesce(p.details->>'partNo', ''), p.user_id)
       p.category, coalesce(p.brand, ''), p.name, p.details, p.notes, p.user_id, 0
  FROM "garage_cars" g
  JOIN "parts" p ON p.id = g.motor_part_id OR p.id = g.esc_part_id
 WHERE NOT EXISTS (
         SELECT 1 FROM "catalog_parts" c
          WHERE c.category = p.category AND lower(c.brand) = lower(coalesce(p.brand, '')) AND lower(c.name) = lower(p.name)
            AND (c.owner_id IS NULL OR c.owner_id = p.user_id))
ON CONFLICT DO NOTHING;
--> statement-breakpoint
UPDATE "garage_cars" g SET "motor_catalog_id" = (
  SELECT c.id FROM "catalog_parts" c JOIN "parts" p ON p.id = g.motor_part_id
   WHERE c.category = 'motors' AND lower(c.brand) = lower(coalesce(p.brand, '')) AND lower(c.name) = lower(p.name)
     AND (c.owner_id IS NULL OR c.owner_id = g.user_id)
   ORDER BY c.owner_id NULLS FIRST LIMIT 1)
 WHERE g.motor_catalog_id IS NULL AND g.motor_part_id IS NOT NULL;
--> statement-breakpoint
UPDATE "garage_cars" g SET "esc_catalog_id" = (
  SELECT c.id FROM "catalog_parts" c JOIN "parts" p ON p.id = g.esc_part_id
   WHERE c.category = 'escs' AND lower(c.brand) = lower(coalesce(p.brand, '')) AND lower(c.name) = lower(p.name)
     AND (c.owner_id IS NULL OR c.owner_id = g.user_id)
   ORDER BY c.owner_id NULLS FIRST LIMIT 1)
 WHERE g.esc_catalog_id IS NULL AND g.esc_part_id IS NOT NULL;
