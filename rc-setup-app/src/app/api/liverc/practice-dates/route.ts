import { NextResponse, type NextRequest } from "next/server";
import { fetchPracticeDates } from "@/lib/liverc";

export const dynamic = "force-dynamic";

/** GET /api/liverc/practice-dates?track=&month=YYYY-MM — practice days in a month (default: latest month). */
export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams;
  try {
    return NextResponse.json(await fetchPracticeDates(q.get("track") ?? "", q.get("month") || null));
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Couldn't reach LiveRC" }, { status: 502 });
  }
}
