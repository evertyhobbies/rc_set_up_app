-- Gearing on the Summary: which fields hold pinion, spur and internal ratio, and the chassis's usual internal ratio
ALTER TABLE "setup_templates" ADD COLUMN IF NOT EXISTS "gearing" jsonb;
