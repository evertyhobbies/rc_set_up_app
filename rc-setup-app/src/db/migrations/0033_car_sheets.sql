-- A racer's own setup sheet (a private template on a chassis), and the sheet a garage car uses
ALTER TABLE "setup_templates" ADD COLUMN IF NOT EXISTS "owner_id" uuid;
--> statement-breakpoint
ALTER TABLE "garage_cars" ADD COLUMN IF NOT EXISTS "template_id" uuid REFERENCES "setup_templates"("id") ON DELETE SET NULL;
