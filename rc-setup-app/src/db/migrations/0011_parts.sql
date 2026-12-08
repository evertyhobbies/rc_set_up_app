-- My Parts: each racer's own motors, speed controllers, tires, tire sauce and bodies
CREATE TABLE IF NOT EXISTS "parts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
	"category" text NOT NULL,
	"brand" text,
	"name" text NOT NULL,
	"details" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"qty" integer DEFAULT 1 NOT NULL,
	"car_model_id" uuid REFERENCES "car_models"("id") ON DELETE SET NULL,
	"retired" boolean DEFAULT false NOT NULL,
	"notes" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "parts_user_category_idx" ON "parts" ("user_id", "category");
