CREATE TABLE IF NOT EXISTS "transponder_brands" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"system" text,
	"notes" text,
	"builtin" boolean DEFAULT false NOT NULL,
	"sort_order" integer DEFAULT 100 NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "transponder_brands_name_uq" ON "transponder_brands" (lower("name"));
--> statement-breakpoint
INSERT INTO "transponder_brands" ("name", "system", "notes", "builtin", "sort_order") VALUES
	('MYLAPS', 'MYLAPS RC4 (loop)', 'RC4, RC4 Pro, RC4 Hybrid. 7-digit number. Formerly AMB.', true, 1),
	('MRT', 'MYLAPS / AMB compatible (loop)', 'Works on AMBrc2/3 and MYLAPS RC3/RC4; not RC4 firmware 4.5+.', true, 2),
	('AMB', 'AMBrc (legacy loop)', 'Older AMBrc transponders (pre-MYLAPS).', true, 3),
	('Robitronic', 'Robitronic Lap Counter (IR)', 'RS163 personal transponder.', true, 4),
	('EasyLap', 'Robitronic compatible (IR)', 'Micro IR transponders, popular for Mini-Z.', true, 5),
	('DasMikro', 'Robitronic / EasyLap compatible (IR)', 'Mini-Z transponders.', true, 6),
	('LapMonitor', 'LapMonitor', 'Personal and multi-user lap counter.', true, 7),
	('TrackMate', 'TrackMate (IR)', 'Infrared; not compatible with iLaps.', true, 8),
	('iLaps', 'iLaps (IR)', 'Infrared; not compatible with TrackMate.', true, 9)
ON CONFLICT DO NOTHING;
--> statement-breakpoint
ALTER TABLE "transponders" ADD COLUMN IF NOT EXISTS "brand_id" uuid REFERENCES "transponder_brands"("id") ON DELETE SET NULL;
--> statement-breakpoint
-- Transponders already entered are 7-digit LiveRC/MYLAPS numbers
UPDATE "transponders" SET "brand_id" = (SELECT "id" FROM "transponder_brands" WHERE "name" = 'MYLAPS')
 WHERE "brand_id" IS NULL AND "number" ~ '^[0-9]{7}$';
