import { NextResponse, type NextRequest } from "next/server";
import { practiceHistory } from "@/lib/practiceSync";
import { getRacerSettings, myTransponder } from "@/lib/racer";
import { currentUserId } from "@/lib/currentUser";
import { effectiveSetups, pinsFor, setupChanges, setupRefs } from "@/lib/practicePins";

export const dynamic = "force-dynamic";

/**
 * GET /api/racer/practice/history?tx= — stored practice sessions for a transponder at the selected track,
 * each with the setup it ran on, plus what changed between consecutive setups.
 */
export async function GET(req: NextRequest) {
  const tx = (req.nextUrl.searchParams.get("tx") ?? "").replace(/\D/g, "");
  const s = await getRacerSettings();
  if (!s.trackSlug || !tx) return NextResponse.json({ error: "Pick a track and transponder" }, { status: 400 });
  if (!(await myTransponder(tx))) return NextResponse.json({ error: "That transponder isn't in your list" }, { status: 404 });
  const userId = await currentUserId();
  const [hist, pins] = await Promise.all([practiceHistory(s.trackSlug, tx), pinsFor(userId, s.trackSlug, [tx])]);
  const eff = effectiveSetups(hist.sessions, pins);
  const sessions = hist.sessions.map((x) => ({ ...x, setupId: eff.get(x.id)?.setupId ?? null }));

  // Setups in the order they were first run, and the changes from each one to the next
  const order: string[] = [];
  for (const x of sessions) if (x.setupId && order[order.length - 1] !== x.setupId) order.push(x.setupId);
  const pairs = order.slice(1).map((id, i) => [order[i], id] as [string, string]);
  const ids = [...new Set(order)];
  const [refs, changes] = await Promise.all([setupRefs(userId, ids), setupChanges(pairs)]);
  return NextResponse.json({ ...hist, sessions, setups: Object.fromEntries(refs.map((r) => [r.id, r])), changes });
}
