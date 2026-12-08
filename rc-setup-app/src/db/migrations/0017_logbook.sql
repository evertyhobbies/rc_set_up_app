CREATE TABLE IF NOT EXISTS "logbook_events" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "kind" text NOT NULL,
  "track_slug" text NOT NULL,
  "track_name" text,
  "event_id" text,
  "name" text NOT NULL,
  "date" text NOT NULL,
  "notes" text,
  "summary" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "saved_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "logbook_events_user_idx" ON "logbook_events" ("user_id", "date");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "logbook_runs" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "logbook_event_id" uuid NOT NULL REFERENCES "logbook_events"("id") ON DELETE CASCADE,
  "session_id" text NOT NULL,
  "transponder" text,
  "car_model_id" uuid REFERENCES "car_models"("id") ON DELETE SET NULL,
  "car_label" text,
  "class_name" text,
  "label" text,
  "at" text,
  "seq" integer,
  "result" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "setup_id" uuid REFERENCES "setups"("id") ON DELETE SET NULL,
  "setup_label" text,
  "setup_pinned" boolean DEFAULT false NOT NULL,
  "prep" jsonb,
  "feedback" jsonb
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "logbook_runs_event_idx" ON "logbook_runs" ("logbook_event_id");
