CREATE TABLE IF NOT EXISTS "model_drawings" (
  "car_model_id" uuid PRIMARY KEY NOT NULL REFERENCES "car_models"("id") ON DELETE CASCADE,
  "image" text NOT NULL,
  "content_type" text NOT NULL,
  "width" integer NOT NULL,
  "height" integer NOT NULL,
  "style" text DEFAULT 'line' NOT NULL,
  "front_axle" real DEFAULT 0.23 NOT NULL,
  "rear_axle" real DEFAULT 0.8 NOT NULL,
  "updated_at" timestamp DEFAULT now() NOT NULL
);
