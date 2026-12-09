import { NextResponse, type NextRequest } from "next/server";
import { lapSeconds } from "@/lib/lapTime";
import { fetchPracticeSessions, type PracticeSession } from "@/lib/liverc";
import { getRacerSettings, listTransponders } from "@/lib/racer";
import { carChoices } from "@/lib/garage";
import { carsOnDate } from "@/lib/transponderCars";
import { currentUserId } from "@/lib/currentUser";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { practiceFeedback, practicePreps } from "@/db/schema";
import { effectiveSetups, pinsFor, setupRefs, versionsByCar, type SessionSetup } from "@/lib/practicePins";

export const dynamic = "force-dynamic";

export type LeaderRow = { driver: string; transponder: string; fast: string | null; laps: number; sessions: number };

/**
 * GET /api/racer/practice?date=YYYY-MM-DD&today=1 — your practice sessions on that day at the
 * selected track (matched by your transponders), plus a best-lap leaderboard for your classes.
 */
export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams;
  const date = q.get("date") ?? "";
  const [s, txs] = await Promise.all([getRacerSettings(), listTransponders()]);
  if (!s.trackSlug) return NextResponse.json({ error: "Pick a track in Timing settings" }, { status: 400 });
  const mineTx = new Set(txs.filter((t) => t.active).map((t) => t.number));
  try {
    const all = await fetchPracticeSessions(s.trackSlug, date, q.get("today") === "1");
    const mine = all.filter((x) => mineTx.has(x.transponder)).sort((a, b) => ((a.at ?? "") < (b.at ?? "") ? -1 : 1));

    // Leaderboard: best lap per driver/transponder in each class you ran that day
    const myClasses = [...new Set(mine.map((m) => m.className))];
    const leaderboards = myClasses.map((cls) => {
      const by = new Map<string, LeaderRow>();
      for (const x of all.filter((a: PracticeSession) => a.className === cls)) {
        const key = x.transponder || x.driver;
        const r = by.get(key) ?? { driver: x.driver, transponder: x.transponder, fast: null, laps: 0, sessions: 0 };
        r.laps += x.laps;
        r.sessions += 1;
        if (lapSeconds(x.fast) < lapSeconds(r.fast) || (r.fast === null && x.fast)) r.fast = x.fast;
        by.set(key, r);
      }
      const rows = [...by.values()].sort((a, b) => (lapSeconds(a.fast) || 1e9) - (lapSeconds(b.fast) || 1e9));
      return { className: cls, rows };
    });

    // Setup each of your sessions ran on (pinned, or carried over), and the versions you can pick from
    const userId = await currentUserId();
    // The car each chip was in that day (chips move between cars)
    const [pins, carOf, models] = await Promise.all([pinsFor(userId, s.trackSlug, [...mineTx]), carsOnDate(userId, date || null), carChoices(userId)]);
    const label = new Map(models.map((m) => [m.id, m.label]));
    const cars = Object.fromEntries(
      [...mineTx].map((n) => [n, carOf[n] ? { id: carOf[n]!, label: label.get(carOf[n]!) ?? null } : null]),
    );
    const eff = effectiveSetups(mine.map((m) => ({ ...m, date, car: carOf[m.transponder] ?? null })), pins);
    const setupOf: Record<string, SessionSetup> = Object.fromEntries(eff);
    const carIds = [...new Set(Object.values(carOf).filter((x): x is string => !!x))];
    const versions = await versionsByCar(userId, carIds);
    const used = [...new Set([...eff.values()].map((x) => x.setupId).filter((x): x is string => !!x))];
    const setups = Object.fromEntries((await setupRefs(userId, used)).map((r) => [r.id, r]));

    const ids = mine.map((m) => m.id);
    const preps = ids.length
      ? await db.select({ id: practicePreps.sessionId }).from(practicePreps).where(and(eq(practicePreps.userId, userId), inArray(practicePreps.sessionId, ids)))
      : [];
    const prepped = preps.map((p) => p.id);
    // Runs with feedback → their 1–10 rating (null when saved without one)
    const fb = ids.length
      ? await db
          .select({ id: practiceFeedback.sessionId, data: practiceFeedback.data })
          .from(practiceFeedback)
          .where(and(eq(practiceFeedback.userId, userId), inArray(practiceFeedback.sessionId, ids)))
      : [];
    const feedback = Object.fromEntries(fb.map((f) => [f.id, (f.data as { rating?: number | null })?.rating ?? null]));

    return NextResponse.json({ date, total: all.length, sessions: mine, leaderboards, cars, setupOf, prepped, feedback, setups, versions, fetchedAt: new Date().toISOString() });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Couldn't reach LiveRC" }, { status: 502 });
  }
}
