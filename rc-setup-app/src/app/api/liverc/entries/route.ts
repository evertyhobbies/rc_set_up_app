import { NextResponse, type NextRequest } from "next/server";
import { fetchEntryList, isSlug } from "@/lib/liverc";

export const dynamic = "force-dynamic";

/** GET /api/liverc/entries?track=slug&event=id — the event's entry list (class, car #, driver, transponder). */
export async function GET(req: NextRequest) {
  const p = req.nextUrl.searchParams;
  const track = p.get("track") ?? "";
  const event = p.get("event") ?? "";
  if (!isSlug(track) || !/^\d+$/.test(event)) return NextResponse.json({ error: "Pick a track and event" }, { status: 400 });
  try {
    return NextResponse.json({ entries: await fetchEntryList(track, event) });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Couldn't reach LiveRC" }, { status: 502 });
  }
}
