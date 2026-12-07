import { NextResponse, type NextRequest } from "next/server";
import { practiceHistory } from "@/lib/practiceSync";
import { getRacerSettings } from "@/lib/racer";

export const dynamic = "force-dynamic";

/** GET /api/racer/practice/history?tx= — stored practice sessions for a transponder at the selected track. */
export async function GET(req: NextRequest) {
  const tx = (req.nextUrl.searchParams.get("tx") ?? "").replace(/\D/g, "");
  const s = await getRacerSettings();
  if (!s.trackSlug || !tx) return NextResponse.json({ error: "Pick a track and transponder" }, { status: 400 });
  return NextResponse.json(await practiceHistory(s.trackSlug, tx));
}
