import { NextResponse, type NextRequest } from "next/server";
import { fetchEvents, isSlug } from "@/lib/liverc";

export const dynamic = "force-dynamic";

/** GET /api/liverc/events?track=slug — the track's events, newest first. */
export async function GET(req: NextRequest) {
  const track = req.nextUrl.searchParams.get("track") ?? "";
  if (!isSlug(track)) return NextResponse.json({ error: "Pick a track" }, { status: 400 });
  try {
    const events = await fetchEvents(track);
    return NextResponse.json({ events: events.slice(0, 40) });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Couldn't reach LiveRC" }, { status: 502 });
  }
}
