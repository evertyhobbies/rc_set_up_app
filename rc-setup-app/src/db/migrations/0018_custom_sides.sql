ALTER TYPE "corner" ADD VALUE IF NOT EXISTS 'L';
--> statement-breakpoint
ALTER TYPE "corner" ADD VALUE IF NOT EXISTS 'R';
--> statement-breakpoint
ALTER TABLE "template_fields" ADD COLUMN IF NOT EXISTS "side" text;
