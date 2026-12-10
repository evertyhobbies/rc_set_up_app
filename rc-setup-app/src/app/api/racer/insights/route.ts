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
export async function GET() {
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

/** POST { from, to } — join days into one view (null/empty resets to the event's day). Max 120 days. */
export async function POST(req: NextRequest) {
  const b = (await req.json().catch(() => ({}))) as {
    from?: unknown;
    to?: unknown;
  };
  let from = day(b.from);
  let to = day(b.to);
  if (from && to && from > to) [from, to] = [to, from];
  if (from && to && Date.parse(to) - Date.parse(from) > 120 * 864e5)
    return NextResponse.json(
      { error: "Join up to 120 days at a time" },
      { status: 400 },
    );
  const userId = await currentUserId();
  await db
    .insert(racerSettings)
    .values({ userId, joinFrom: from, joinTo: to, updatedAt: new Date() })
    .onConflictDoUpdate({
      target: racerSettings.userId,
      set: { joinFrom: from, joinTo: to, updatedAt: new Date() },
    });
  revalidatePath("/racer");
  return NextResponse.json({ ok: true });
}
