-- Dashboard insights: the exact days joined (comma-separated YYYY-MM-DD), so practice days needn't be next to each other
ALTER TABLE "racer_settings" ADD COLUMN IF NOT EXISTS "join_days" text;
