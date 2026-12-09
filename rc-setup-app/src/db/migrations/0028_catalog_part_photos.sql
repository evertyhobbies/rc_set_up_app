-- A reference photo per catalog part (bodies first), shown in the catalog, the Summary and the garage
CREATE TABLE IF NOT EXISTS "catalog_part_photos" (
  "part_id" uuid PRIMARY KEY NOT NULL REFERENCES "catalog_parts"("id") ON DELETE CASCADE,
  "image" text NOT NULL,
  "content_type" text NOT NULL,
  "width" integer NOT NULL,
  "height" integer NOT NULL,
  "updated_at" timestamp DEFAULT now() NOT NULL
);
