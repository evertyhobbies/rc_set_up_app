import { NextResponse, type NextRequest } from "next/server";
import { fetchStandings } from "@/lib/liverc";

export const dynamic = "force-dynamic";

/** GET /api/liverc/standings?track=&p=&id=&o= — an Overall Results & Rankings page, one table per class. */
export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams;
  try {
    const tables = await fetchStandings(q.get("track") ?? "", q.get("p") ?? "", q.get("id") ?? "", q.get("o"));
    return NextResponse.json({ tables });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Couldn't reach LiveRC";
    return NextResponse.json({ error: msg }, { status: msg === "Bad page" ? 400 : 502 });
  }
}
