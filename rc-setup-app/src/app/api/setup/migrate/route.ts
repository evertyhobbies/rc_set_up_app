import { neon } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";
import { migrate } from "drizzle-orm/neon-http/migrator";
import { sessionUser } from "@/lib/currentUser";
import { NextResponse } from "next/server";

// Visit /api/setup/migrate once after deploying, with DATABASE_URL set in
// Vercel's project env vars, to apply the schema. Safe to re-visit — Drizzle
// tracks which migrations already ran and skips them.
export async function GET() {
  // Admin only once sign-in is set up. Until the admin's email is on file (the
  // first run of migration 0009), it stays open so that migration can run.
  if (process.env.AUTH_GOOGLE_ID || process.env.VERCEL) {
    const bootstrapped = await neon(process.env.DATABASE_URL!)`SELECT 1 FROM users WHERE role = 'admin' AND email IS NOT NULL LIMIT 1`
      .then((r) => r.length > 0)
      .catch(() => true); // can't tell: fail closed
    // The signed-in admin, even while previewing as the demo racer
    if (bootstrapped && (await sessionUser().catch(() => null))?.role !== "admin")
      return NextResponse.json({ ok: false, error: "Admins only" }, { status: 403 });
  }
  try {
    const sql = neon(process.env.DATABASE_URL!);
    const db = drizzle(sql);
    await migrate(db, { migrationsFolder: "./src/db/migrations" });
    return NextResponse.json({ ok: true, message: "Schema applied." });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : String(err) },
      { status: 500 }
    );
  }
}
