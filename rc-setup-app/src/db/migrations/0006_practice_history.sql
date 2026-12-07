CREATE TABLE IF NOT EXISTS "practice_months" (
	"track_slug" text NOT NULL,
	"month" text NOT NULL,
	"complete" boolean DEFAULT false NOT NULL,
	"fetched_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "practice_months_pk" PRIMARY KEY ("track_slug", "month")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "practice_days" (
	"track_slug" text NOT NULL,
	"date" text NOT NULL,
	"sessions" integer DEFAULT 0 NOT NULL,
	"scanned_at" timestamp,
	"complete" boolean DEFAULT false NOT NULL,
	"class_best" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"scanned_tx" text DEFAULT '' NOT NULL,
	CONSTRAINT "practice_days_pk" PRIMARY KEY ("track_slug", "date")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "practice_sessions" (
	"id" text PRIMARY KEY NOT NULL,
	"track_slug" text NOT NULL,
	"transponder" text NOT NULL,
	"date" text NOT NULL,
	"at" text,
	"driver" text,
	"class_name" text,
	"laps" integer DEFAULT 0 NOT NULL,
	"length" text,
	"fast" text,
	"avg" text,
	"detail" jsonb,
	"setup_id" uuid REFERENCES "setups"("id") ON DELETE SET NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "practice_sessions_tx_idx" ON "practice_sessions" ("track_slug", "transponder", "date");
