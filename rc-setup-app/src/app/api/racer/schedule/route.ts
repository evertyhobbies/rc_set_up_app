import { NextResponse } from "next/server";
import { buildSchedule } from "@/lib/raceSchedule";
import { getRacerSettings, listTransponders } from "@/lib/racer";

export const dynamic = "force-dynamic";

/** GET /api/racer/schedule — the racer's heats for the chosen LiveRC event, plus the race queue. */
export async function GET() {
  const [s, txs] = await Promise.all([getRacerSettings(), listTransponders()]);
  if (!s.trackSlug || !s.eventId) return NextResponse.json({ error: "Pick a track and event in Timing settings" }, { status: 400 });
  const active = txs.filter((t) => t.active).map((t) => t.number);
  try {
    return NextResponse.json(await buildSchedule(s.trackSlug, s.eventId, active));
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Couldn't reach LiveRC" }, { status: 502 });
  }
}
