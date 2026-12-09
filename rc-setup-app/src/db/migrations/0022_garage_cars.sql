-- Catalog: a model is its whole name ("X4 '26"); the separate year goes
UPDATE "car_models" SET "model_name" = "name", "year" = NULL WHERE "year" IS NOT NULL OR "model_name" IS DISTINCT FROM "name";
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "garage_cars" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "chassis_model_id" uuid NOT NULL REFERENCES "car_models"("id"),
  "name" text NOT NULL,
  "car_class" text,
  "body" text,
  "notes" text,
  "motor_part_id" uuid REFERENCES "parts"("id") ON DELETE SET NULL,
  "esc_part_id" uuid REFERENCES "parts"("id") ON DELETE SET NULL,
  "sort_order" integer DEFAULT 0 NOT NULL,
  "created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "setups" ADD COLUMN IF NOT EXISTS "garage_car_id" uuid REFERENCES "garage_cars"("id") ON DELETE CASCADE;
--> statement-breakpoint
ALTER TABLE "transponders" ADD COLUMN IF NOT EXISTS "garage_car_id" uuid REFERENCES "garage_cars"("id") ON DELETE SET NULL;
--> statement-breakpoint
ALTER TABLE "transponder_cars" ADD COLUMN IF NOT EXISTS "garage_car_id" uuid REFERENCES "garage_cars"("id") ON DELETE SET NULL;
--> statement-breakpoint
ALTER TABLE "parts" ADD COLUMN IF NOT EXISTS "garage_car_id" uuid REFERENCES "garage_cars"("id") ON DELETE SET NULL;
--> statement-breakpoint
ALTER TABLE "logbook_runs" ADD COLUMN IF NOT EXISTS "garage_car_id" uuid REFERENCES "garage_cars"("id") ON DELETE SET NULL;
--> statement-breakpoint
-- One garage car for each model a racer already uses, named after the transponder alias (or their name for it)
INSERT INTO "garage_cars" ("user_id", "chassis_model_id", "name", "notes")
SELECT u.user_id, u.model_id,
       coalesce(
         nullif(n.nickname, ''),
         (SELECT t.class_label FROM transponders t
           WHERE t.user_id = u.user_id AND t.car_model_id = u.model_id AND coalesce(t.class_label, '') <> ''
           ORDER BY t.sort_order LIMIT 1),
         m.manufacturer || ' ' || m.name),
       n.notes
  FROM (
    SELECT user_id, car_model_id AS model_id FROM setups WHERE car_model_id IS NOT NULL
    UNION SELECT user_id, car_model_id FROM transponders WHERE car_model_id IS NOT NULL
    UNION SELECT user_id, car_model_id FROM transponder_cars WHERE car_model_id IS NOT NULL
    UNION SELECT user_id, car_model_id FROM parts WHERE car_model_id IS NOT NULL
    UNION SELECT user_id, car_model_id FROM car_nicknames
    UNION SELECT e.user_id, r.car_model_id FROM logbook_runs r JOIN logbook_events e ON e.id = r.logbook_event_id WHERE r.car_model_id IS NOT NULL
  ) u
  JOIN car_models m ON m.id = u.model_id
  LEFT JOIN car_nicknames n ON n.user_id = u.user_id AND n.car_model_id = u.model_id
 WHERE NOT EXISTS (SELECT 1 FROM garage_cars g WHERE g.user_id = u.user_id AND g.chassis_model_id = u.model_id);
--> statement-breakpoint
UPDATE "garage_cars" g SET "sort_order" = o.n
  FROM (SELECT id, (row_number() OVER (PARTITION BY user_id ORDER BY lower(name)) - 1)::int AS n FROM garage_cars) o
 WHERE o.id = g.id;
--> statement-breakpoint
UPDATE "setups" s SET "garage_car_id" = g.id FROM "garage_cars" g
 WHERE s.garage_car_id IS NULL AND g.user_id = s.user_id AND g.chassis_model_id = s.car_model_id;
--> statement-breakpoint
UPDATE "transponders" t SET "garage_car_id" = g.id FROM "garage_cars" g
 WHERE t.garage_car_id IS NULL AND g.user_id = t.user_id AND g.chassis_model_id = t.car_model_id;
--> statement-breakpoint
UPDATE "transponder_cars" c SET "garage_car_id" = g.id FROM "garage_cars" g
 WHERE c.garage_car_id IS NULL AND g.user_id = c.user_id AND g.chassis_model_id = c.car_model_id;
--> statement-breakpoint
UPDATE "parts" p SET "garage_car_id" = g.id FROM "garage_cars" g
 WHERE p.garage_car_id IS NULL AND g.user_id = p.user_id AND g.chassis_model_id = p.car_model_id;
--> statement-breakpoint
UPDATE "logbook_runs" r SET "garage_car_id" = g.id FROM "logbook_events" e, "garage_cars" g
 WHERE r.garage_car_id IS NULL AND e.id = r.logbook_event_id AND g.user_id = e.user_id AND g.chassis_model_id = r.car_model_id;
--> statement-breakpoint
-- One master per garage car (was one per racer and model)
DROP INDEX IF EXISTS "setups_one_master_per_user_model";
--> statement-breakpoint
DROP INDEX IF EXISTS "setups_one_master_per_model";
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "setups_one_master_per_car" ON "setups" ("garage_car_id") WHERE "is_master";
--> statement-breakpoint
DROP INDEX IF EXISTS "setups_version_per_user_model";
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "setups_version_per_car" ON "setups" ("garage_car_id", "version_no") WHERE "version_no" IS NOT NULL;
