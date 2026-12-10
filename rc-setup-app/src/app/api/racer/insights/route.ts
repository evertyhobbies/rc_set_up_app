import { NextResponse, type NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { racerSettings } from "@/db/schema";
import { buildInsights } from "@/lib/insights";
import { getRacerSettings, listTransponders } from "@/lib/racer";
import { currentUserId } from "@/lib/currentUser";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** GET /api/racer/insights — your runs and your class's numbers over the joined days, for the dashboard panel. */
export async function GET(req: NextRequest) {
  // ?days=2026-12-03,2026-12-05 shows those days (the dashboard's day bar); else the saved choice
  const q = (req.nextUrl.searchParams.get("days") ?? "").split(",").filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)).slice(0, 120);
  const [s, txs] = await Promise.all([getRacerSettings(), listTransponders()]);
  if (!s.trackSlug)
    return NextResponse.json({ error: "Pick a track first" }, { status: 400 });
  const active = txs.filter((t) => t.active).map((t) => t.number);
  try {
    return NextResponse.json(
      await buildInsights({
        slug: s.trackSlug,
        eventId: s.eventId,
        eventDate: s.eventDate,
        joinFrom: s.joinFrom,
        joinTo: s.joinTo,
        joinDays: q.length ? q.join(",") : s.joinDays,
        txs: active,
      }),
    );
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Couldn't build the insights" },
      { status: 502 },
    );
  }
}

const day = (v: unknown) =>
  typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null;

/** POST { days: ["2026-12-03", …] } — join exactly these days (empty/none resets to the event's days). Max 120 days. */
export async function POST(req: NextRequest) {
  const b = (await req.json().catch(() => ({}))) as { days?: unknown };
  const days = [...new Set((Array.isArray(b.days) ? b.days : []).map(day).filter((d): d is string => !!d))].sort();
  if (days.length > 120) return NextResponse.json({ error: "Join up to 120 days at a time" }, { status: 400 });
  const joinDays = days.length ? days.join(",") : null;
  const userId = await currentUserId();
  await db
    .insert(racerSettings)
    .values({ userId, joinDays, joinFrom: null, joinTo: null, updatedAt: new Date() })
    .onConflictDoUpdate({ target: racerSettings.userId, set: { joinDays, joinFrom: null, joinTo: null, updatedAt: new Date() } });
  revalidatePath("/racer");
  return NextResponse.json({ ok: true });
}
