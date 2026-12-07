import { NextResponse, type NextRequest } from "next/server";
import { fetchPracticeDetail } from "@/lib/liverc";

export const dynamic = "force-dynamic";

/** GET /api/liverc/practice-session?track=&id= — one practice session: stats and every lap. */
export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams;
  try {
    return NextResponse.json(await fetchPracticeDetail(q.get("track") ?? "", q.get("id") ?? ""));
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Couldn't reach LiveRC" }, { status: 502 });
  }
}
