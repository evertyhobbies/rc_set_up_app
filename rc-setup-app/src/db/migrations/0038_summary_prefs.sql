-- What each racer hides on the Summary, per chassis family (e.g. every Xray X4 year shares one choice)
CREATE TABLE IF NOT EXISTS "summary_prefs" (
  "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "family" text NOT NULL,
  "hidden" jsonb NOT NULL DEFAULT '[]'::jsonb,
  "updated_at" timestamp NOT NULL DEFAULT now(),
  PRIMARY KEY ("user_id", "family")
);
