CREATE TABLE IF NOT EXISTS "practice_feedback" (
  "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "session_id" text NOT NULL REFERENCES "practice_sessions"("id") ON DELETE CASCADE,
  "data" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "updated_at" timestamp DEFAULT now() NOT NULL,
  CONSTRAINT "practice_feedback_pk" PRIMARY KEY ("user_id", "session_id")
);
