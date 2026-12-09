-- A chassis file can carry a link (the maker's page or PDF), with or without an uploaded file
ALTER TABLE "model_files" ADD COLUMN IF NOT EXISTS "url" text;
--> statement-breakpoint
ALTER TABLE "model_files" ALTER COLUMN "filename" DROP NOT NULL;
--> statement-breakpoint
ALTER TABLE "model_files" ALTER COLUMN "pathname" DROP NOT NULL;
