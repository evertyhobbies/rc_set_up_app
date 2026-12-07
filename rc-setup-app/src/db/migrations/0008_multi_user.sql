-- Multi-user groundwork: every racer's own data has an owner; catalog rows are
-- system-wide (owner_id NULL) or a racer's private addition (owner_id set).
CREATE TABLE IF NOT EXISTS "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" text,
	"name" text,
	"image" text,
	"role" text DEFAULT 'racer' NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "users_email_uq" ON "users" (lower("email"));
--> statement-breakpoint
-- The app's owner (admin). Existing data becomes theirs; login attaches an email later.
INSERT INTO "users" ("name", "role")
SELECT 'Owner', 'admin' WHERE NOT EXISTS (SELECT 1 FROM "users" WHERE "role" = 'admin');
--> statement-breakpoint

-- Personal tables -------------------------------------------------------------
ALTER TABLE "setups" ADD COLUMN IF NOT EXISTS "user_id" uuid REFERENCES "users"("id") ON DELETE CASCADE;
--> statement-breakpoint
UPDATE "setups" SET "user_id" = (SELECT "id" FROM "users" WHERE "role" = 'admin' ORDER BY "created_at" LIMIT 1) WHERE "user_id" IS NULL;
--> statement-breakpoint
ALTER TABLE "setups" ALTER COLUMN "user_id" SET NOT NULL;
--> statement-breakpoint
DROP INDEX IF EXISTS "setups_one_master_per_model";
--> statement-breakpoint
DROP INDEX IF EXISTS "setups_version_per_model";
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "setups_one_master_per_user_model" ON "setups" ("user_id", "car_model_id") WHERE "is_master";
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "setups_version_per_user_model" ON "setups" ("user_id", "car_model_id", "version_no") WHERE "version_no" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "setups_user_idx" ON "setups" ("user_id");
--> statement-breakpoint

ALTER TABLE "cars" ADD COLUMN IF NOT EXISTS "user_id" uuid REFERENCES "users"("id") ON DELETE CASCADE;
--> statement-breakpoint
UPDATE "cars" SET "user_id" = (SELECT "id" FROM "users" WHERE "role" = 'admin' ORDER BY "created_at" LIMIT 1) WHERE "user_id" IS NULL;
--> statement-breakpoint
ALTER TABLE "cars" ALTER COLUMN "user_id" SET NOT NULL;
--> statement-breakpoint

ALTER TABLE "transponders" ADD COLUMN IF NOT EXISTS "user_id" uuid REFERENCES "users"("id") ON DELETE CASCADE;
--> statement-breakpoint
UPDATE "transponders" SET "user_id" = (SELECT "id" FROM "users" WHERE "role" = 'admin' ORDER BY "created_at" LIMIT 1) WHERE "user_id" IS NULL;
--> statement-breakpoint
ALTER TABLE "transponders" ALTER COLUMN "user_id" SET NOT NULL;
--> statement-breakpoint
DROP INDEX IF EXISTS "transponders_number_uq";
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "transponders_user_number_uq" ON "transponders" ("user_id", "number");
--> statement-breakpoint

-- Racer settings: one row per racer instead of a single "me" row
ALTER TABLE "racer_settings" ADD COLUMN IF NOT EXISTS "user_id" uuid REFERENCES "users"("id") ON DELETE CASCADE;
--> statement-breakpoint
UPDATE "racer_settings" SET "user_id" = (SELECT "id" FROM "users" WHERE "role" = 'admin' ORDER BY "created_at" LIMIT 1) WHERE "user_id" IS NULL;
--> statement-breakpoint
ALTER TABLE "racer_settings" DROP CONSTRAINT IF EXISTS "racer_settings_pkey";
--> statement-breakpoint
ALTER TABLE "racer_settings" DROP COLUMN IF EXISTS "id";
--> statement-breakpoint
ALTER TABLE "racer_settings" ALTER COLUMN "user_id" SET NOT NULL;
--> statement-breakpoint
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'racer_settings_user_pk') THEN
    ALTER TABLE "racer_settings" ADD CONSTRAINT "racer_settings_user_pk" PRIMARY KEY ("user_id");
  END IF;
END $$;
--> statement-breakpoint

-- Which setup a racer ran in a practice session (personal; sessions themselves are shared LiveRC data)
CREATE TABLE IF NOT EXISTS "practice_pins" (
	"user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
	"session_id" text NOT NULL REFERENCES "practice_sessions"("id") ON DELETE CASCADE,
	"setup_id" uuid NOT NULL REFERENCES "setups"("id") ON DELETE CASCADE,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "practice_pins_pk" PRIMARY KEY ("user_id", "session_id")
);
--> statement-breakpoint
INSERT INTO "practice_pins" ("user_id", "session_id", "setup_id")
SELECT s."user_id", p."id", p."setup_id" FROM "practice_sessions" p JOIN "setups" s ON s."id" = p."setup_id"
 WHERE p."setup_id" IS NOT NULL
ON CONFLICT DO NOTHING;
--> statement-breakpoint
ALTER TABLE "practice_sessions" DROP COLUMN IF EXISTS "setup_id";
--> statement-breakpoint

-- Catalog tables: NULL owner = system list (admin-managed); set = a racer's private addition
ALTER TABLE "car_types" ADD COLUMN IF NOT EXISTS "owner_id" uuid REFERENCES "users"("id") ON DELETE CASCADE;
--> statement-breakpoint
ALTER TABLE "manufacturers" ADD COLUMN IF NOT EXISTS "owner_id" uuid REFERENCES "users"("id") ON DELETE CASCADE;
--> statement-breakpoint
ALTER TABLE "scales" ADD COLUMN IF NOT EXISTS "owner_id" uuid REFERENCES "users"("id") ON DELETE CASCADE;
--> statement-breakpoint
ALTER TABLE "car_models" ADD COLUMN IF NOT EXISTS "owner_id" uuid REFERENCES "users"("id") ON DELETE CASCADE;
--> statement-breakpoint
ALTER TABLE "transponder_brands" ADD COLUMN IF NOT EXISTS "owner_id" uuid REFERENCES "users"("id") ON DELETE CASCADE;
--> statement-breakpoint
DROP INDEX IF EXISTS "transponder_brands_name_uq";
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "transponder_brands_owner_name_uq" ON "transponder_brands" (coalesce("owner_id"::text, ''), lower("name"));
