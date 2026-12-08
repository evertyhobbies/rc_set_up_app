import { NextResponse, type NextRequest } from "next/server";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { practiceFeedback, practicePreps } from "@/db/schema";
import { currentUserId } from "@/lib/currentUser";
import { raceSetups, setupRefs, versionsByModel } from "@/lib/practicePins";
import { getRacerSettings, listTransponders } from "@/lib/racer";
import { carsOnDate } from "@/lib/transponderCars";

export const dynamic = "force-dynamic";

/**
 * POST /api/racer/race-notes { races: [{ id, tx, seq }] } — for your races in the current event: the setup
 * each runs on (attached, or carried over), which have tire prep and feedback, and the versions to pick from.
 */
export async function POST(req: NextRequest) {
  const b = (await req.json().catch(() => ({}))) as { races?: unknown };
  const [s, txs, userId] = await Promise.all([getRacerSettings(), listTransponders(), currentUserId()]);
  if (!s.trackSlug) return NextResponse.json({ error: "Pick a track first" }, { status: 400 });
  const mine = new Set(txs.map((t) => t.number));
  const races = (Array.isArray(b.races) ? b.races : [])
    .slice(0, 300)
    .map((r) => r as { id?: unknown; tx?: unknown; seq?: unknown })
    .filter((r) => typeof r.id === "string" && /^r[0-9A-Za-z-]{3,79}$/.test(r.id) && mine.has(String(r.tx)) && Number.isInteger(r.seq))
    .map((r) => ({ id: r.id as string, tx: String(r.tx), seq: r.seq as number }));
  const ids = races.map((r) => r.id);
  // The car each chip is in for this event
  const carOf = await carsOnDate(userId, s.eventDate);

  const [eff, preps, fb, versions] = await Promise.all([
    raceSetups(userId, s.trackSlug, races, s.eventDate, carOf),
    ids.length
      ? db.select({ id: practicePreps.sessionId }).from(practicePreps).where(and(eq(practicePreps.userId, userId), inArray(practicePreps.sessionId, ids)))
      : [],
    ids.length
      ? db
          .select({ id: practiceFeedback.sessionId, data: practiceFeedback.data })
          .from(practiceFeedback)
          .where(and(eq(practiceFeedback.userId, userId), inArray(practiceFeedback.sessionId, ids)))
      : [],
    versionsByModel(userId, [...new Set(txs.map((t) => carOf[t.number]).filter((x): x is string => !!x))]),
  ]);
  const used = [...new Set([...eff.values()].map((x) => x.setupId).filter((x): x is string => !!x))];
  const setups = Object.fromEntries((await setupRefs(userId, used)).map((r) => [r.id, r]));
  return NextResponse.json({
    setupOf: Object.fromEntries(eff),
    setups,
    versions,
    prepped: preps.map((p) => p.id),
    feedback: Object.fromEntries(fb.map((f) => [f.id, (f.data as { rating?: number | null })?.rating ?? null])),
  });
}
