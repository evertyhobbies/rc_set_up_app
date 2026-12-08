CREATE TABLE IF NOT EXISTS "transponder_cars" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "transponder_id" uuid NOT NULL REFERENCES "transponders"("id") ON DELETE CASCADE,
  "car_model_id" uuid REFERENCES "car_models"("id") ON DELETE SET NULL,
  "from_date" date NOT NULL,
  "created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "transponder_cars_tx_date" ON "transponder_cars" ("transponder_id", "from_date");
--> statement-breakpoint
-- Each transponder's current car covers all of its past runs until it is moved
INSERT INTO "transponder_cars" ("user_id", "transponder_id", "car_model_id", "from_date")
SELECT t."user_id", t."id", t."car_model_id", DATE '2000-01-01' FROM "transponders" t
 WHERE t."car_model_id" IS NOT NULL
   AND NOT EXISTS (SELECT 1 FROM "transponder_cars" c WHERE c."transponder_id" = t."id");
