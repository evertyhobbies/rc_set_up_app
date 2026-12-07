import { NextResponse, type NextRequest } from "next/server";
import { fetchTracks, slugFrom } from "@/lib/liverc";

export const dynamic = "force-dynamic";

/** GET /api/liverc/tracks?q= — LiveRC tracks matching a name or link; active tracks first. */
export async function GET(req: NextRequest) {
  const q = (req.nextUrl.searchParams.get("q") ?? "").trim().toLowerCase();
  try {
    const all = await fetchTracks();
    const asSlug = q.includes("liverc.com") ? slugFrom(q) : null;
    const words = q.split(/\s+/).filter(Boolean);
    const hits = all.filter((t) => {
      if (asSlug) return t.slug === asSlug;
      const hay = `${t.name} ${t.slug} ${t.event ?? ""}`.toLowerCase();
      return words.every((w) => hay.includes(w));
    });
    // Racing now, then practicing, then by LiveRC's own order (most recent activity)
    const rank = (a: (typeof hits)[number]) => (a.activity === "racing" ? 0 : a.activity === "practice" ? 1 : 2);
    hits.sort((a, b) => rank(a) - rank(b));
    return NextResponse.json({ tracks: hits.slice(0, 30), total: hits.length });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Couldn't reach LiveRC" }, { status: 502 });
  }
}
