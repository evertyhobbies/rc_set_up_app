-- Electronics, Tires and Body blocks on the Summary: which fields hold each value
ALTER TABLE "setup_templates" ADD COLUMN IF NOT EXISTS "blocks" jsonb;
