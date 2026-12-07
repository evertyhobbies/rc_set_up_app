import { NextResponse, type NextRequest } from "next/server";
import { practiceHistory } from "@/lib/practiceSync";
import { getRacerSettings, myTransponder } from "@/lib/racer";

export const dynamic = "force-dynamic";

/** GET /api/racer/practice/history?tx= — stored practice sessions for a transponder at the selected track. */
export async function GET(req: NextRequest) {
  const tx = (req.nextUrl.searchParams.get("tx") ?? "").replace(/\D/g, "");
  const s = await getRacerSettings();
  if (!s.trackSlug || !tx) return NextResponse.json({ error: "Pick a track and transponder" }, { status: 400 });
  if (!(await myTransponder(tx))) return NextResponse.json({ error: "That transponder isn't in your list" }, { status: 404 });
  return NextResponse.json(await practiceHistory(s.trackSlug, tx));
}
