CREATE TABLE IF NOT EXISTS "car_nicknames" (
  "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "car_model_id" uuid NOT NULL REFERENCES "car_models"("id") ON DELETE CASCADE,
  "nickname" text,
  "notes" text,
  "updated_at" timestamp DEFAULT now() NOT NULL,
  CONSTRAINT "car_nicknames_pk" PRIMARY KEY ("user_id", "car_model_id")
);
