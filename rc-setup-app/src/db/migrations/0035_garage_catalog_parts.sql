-- One parts list: My Parts folds into the parts catalog. Everyone's entries have owner_id null; a racer's own have
-- owner_id = them. Garage cars pick their motor and ESC from it, and practice prep its tires and sauce.
ALTER TABLE "garage_cars" ADD COLUMN IF NOT EXISTS "motor_catalog_id" uuid REFERENCES "catalog_parts"("id") ON DELETE SET NULL;
--> statement-breakpoint
ALTER TABLE "garage_cars" ADD COLUMN IF NOT EXISTS "esc_catalog_id" uuid REFERENCES "catalog_parts"("id") ON DELETE SET NULL;
--> statement-breakpoint
-- Each racer's My Parts (in use, or on a car) the catalog doesn't already have become their own catalog entries
INSERT INTO "catalog_parts" ("category", "brand", "name", "details", "notes", "owner_id", "sort_order")
SELECT DISTINCT ON (p.category, lower(coalesce(p.brand, '')), lower(p.name), coalesce(p.details->>'partNo', ''), p.user_id)
       p.category, coalesce(p.brand, ''), p.name, p.details, p.notes, p.user_id,
       (SELECT coalesce(max(sort_order), 0) + 1 FROM "catalog_parts")
  FROM "parts" p
 WHERE (NOT p.retired OR EXISTS (SELECT 1 FROM "garage_cars" g WHERE g.motor_part_id = p.id OR g.esc_part_id = p.id))
   AND NOT EXISTS (
         SELECT 1 FROM "catalog_parts" c
          WHERE c.category = p.category AND lower(c.brand) = lower(coalesce(p.brand, '')) AND lower(c.name) = lower(p.name)
            AND (c.owner_id IS NULL OR c.owner_id = p.user_id))
 ORDER BY p.category, lower(coalesce(p.brand, '')), lower(p.name), coalesce(p.details->>'partNo', ''), p.user_id, p.created_at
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
--> statement-breakpoint
-- Saved practice/race prep points its sauce and tires at the catalog entry instead of the My Parts row
-- (each pick also keeps its label, so one that can't be matched still reads as before)
UPDATE "practice_preps" pp SET "data" = jsonb_set(pp.data, '{sauce,id}', to_jsonb(m.cid))
  FROM (SELECT p.id::text AS pid,
               (SELECT c.id::text FROM "catalog_parts" c
                 WHERE c.category = p.category AND lower(c.brand) = lower(coalesce(p.brand, '')) AND lower(c.name) = lower(p.name)
                   AND (c.owner_id IS NULL OR c.owner_id = p.user_id)
                 ORDER BY c.owner_id NULLS FIRST LIMIT 1) AS cid
          FROM "parts" p) m
 WHERE pp.data->'sauce'->>'id' = m.pid AND m.cid IS NOT NULL;
--> statement-breakpoint
UPDATE "practice_preps" pp SET "data" = jsonb_set(pp.data, '{front,tire,id}', to_jsonb(m.cid))
  FROM (SELECT p.id::text AS pid,
               (SELECT c.id::text FROM "catalog_parts" c
                 WHERE c.category = p.category AND lower(c.brand) = lower(coalesce(p.brand, '')) AND lower(c.name) = lower(p.name)
                   AND (c.owner_id IS NULL OR c.owner_id = p.user_id)
                 ORDER BY c.owner_id NULLS FIRST LIMIT 1) AS cid
          FROM "parts" p) m
 WHERE pp.data->'front'->'tire'->>'id' = m.pid AND m.cid IS NOT NULL;
--> statement-breakpoint
UPDATE "practice_preps" pp SET "data" = jsonb_set(pp.data, '{rear,tire,id}', to_jsonb(m.cid))
  FROM (SELECT p.id::text AS pid,
               (SELECT c.id::text FROM "catalog_parts" c
                 WHERE c.category = p.category AND lower(c.brand) = lower(coalesce(p.brand, '')) AND lower(c.name) = lower(p.name)
                   AND (c.owner_id IS NULL OR c.owner_id = p.user_id)
                 ORDER BY c.owner_id NULLS FIRST LIMIT 1) AS cid
          FROM "parts" p) m
 WHERE pp.data->'rear'->'tire'->>'id' = m.pid AND m.cid IS NOT NULL;
