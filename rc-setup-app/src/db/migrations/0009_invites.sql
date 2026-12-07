-- Invite-only sign-in: Google accounts on this list (or existing racers) can sign in.
CREATE TABLE IF NOT EXISTS "invites" (
	"email" text PRIMARY KEY NOT NULL,
	"invited_by" uuid REFERENCES "users"("id") ON DELETE SET NULL,
	"note" text,
	"accepted_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
-- The owner (admin) signs in with this Google account and keeps all existing data
UPDATE "users" SET "email" = 'tyler@evertyhobbies.com'
 WHERE "id" = (SELECT "id" FROM "users" WHERE "role" = 'admin' ORDER BY "created_at" LIMIT 1)
   AND "email" IS NULL
   AND NOT EXISTS (SELECT 1 FROM "users" WHERE lower("email") = 'tyler@evertyhobbies.com');
--> statement-breakpoint
INSERT INTO "invites" ("email", "invited_by", "note")
SELECT 'mkandrews23@gmail.com', (SELECT "id" FROM "users" WHERE "role" = 'admin' ORDER BY "created_at" LIMIT 1), 'Beta tester'
ON CONFLICT DO NOTHING;
