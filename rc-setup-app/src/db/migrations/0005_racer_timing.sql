CREATE TABLE IF NOT EXISTS "racer_settings" (
	"id" text PRIMARY KEY DEFAULT 'me' NOT NULL,
	"track_slug" text,
	"track_name" text,
	"event_id" text,
	"event_name" text,
	"event_date" text,
	"turnaround_sec" integer DEFAULT 90 NOT NULL,
	"alert_min" integer DEFAULT 10 NOT NULL,
	"tire_sauce_min" integer,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "transponders" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"number" text NOT NULL,
	"class_label" text,
	"car_model_id" uuid REFERENCES "car_models"("id") ON DELETE SET NULL,
	"active" boolean DEFAULT true NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "transponders_number_uq" ON "transponders" ("number");
