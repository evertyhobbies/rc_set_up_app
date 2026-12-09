CREATE TABLE IF NOT EXISTS "car_photos" (
  "garage_car_id" uuid PRIMARY KEY NOT NULL REFERENCES "garage_cars"("id") ON DELETE CASCADE,
  "image" text NOT NULL,
  "content_type" text NOT NULL,
  "width" integer NOT NULL,
  "height" integer NOT NULL,
  "updated_at" timestamp DEFAULT now() NOT NULL
);
