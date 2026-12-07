import { NextResponse, type NextRequest } from "next/server";
import { fetchHeatSheet, isSlug } from "@/lib/liverc";

export const dynamic = "force-dynamic";

/** GET /api/liverc/heatsheet?track=slug&id=heatSheetId — one round's race lineup. */
export async function GET(req: NextRequest) {
  const p = req.nextUrl.searchParams;
  const track = p.get("track") ?? "";
  const id = p.get("id") ?? "";
  if (!isSlug(track) || !/^\d+$/.test(id)) return NextResponse.json({ error: "Pick a round" }, { status: 400 });
  try {
    return NextResponse.json({ races: await fetchHeatSheet(track, id) });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Couldn't reach LiveRC" }, { status: 502 });
  }
}
