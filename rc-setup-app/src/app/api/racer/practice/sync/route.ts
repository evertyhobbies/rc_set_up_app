import { NextResponse, type NextRequest } from "next/server";
import { syncStep } from "@/lib/practiceSync";
import { getRacerSettings, listTransponders } from "@/lib/racer";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** POST /api/racer/practice/sync { months } — one step of syncing practice history; call until done. */
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const months = Math.min(120, Math.max(1, Number(body.months) || 6));
  const [s, txs] = await Promise.all([getRacerSettings(), listTransponders()]);
  if (!s.trackSlug) return NextResponse.json({ error: "Pick a track in Timing settings" }, { status: 400 });
  try {
    return NextResponse.json(await syncStep(s.trackSlug, txs.map((t) => t.number), months));
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Couldn't reach LiveRC" }, { status: 502 });
  }
}
