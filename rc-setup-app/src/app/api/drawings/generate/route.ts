import { NextResponse, type NextRequest } from "next/server";
import { currentUser } from "@/lib/currentUser";
import { aiDrawing, AiNotConfigured } from "@/lib/ai";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Admin: a photo of a chassis → a clean top-down SVG line drawing, for the Summary drawing editor. */
export async function POST(req: NextRequest) {
  const me = await currentUser();
  if (me.role !== "admin") return NextResponse.json({ error: "Admins only" }, { status: 403 });
  const b = (await req.json().catch(() => ({}))) as { image?: unknown; notes?: unknown };
  const m = typeof b.image === "string" ? b.image.match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/) : null;
  if (!m) return NextResponse.json({ error: "Send a JPG, PNG or WebP photo" }, { status: 400 });
  if (m[2].length * 0.75 > 5 * 1024 * 1024) return NextResponse.json({ error: "Photo is too large" }, { status: 400 });
  const notes = typeof b.notes === "string" ? b.notes.trim().slice(0, 500) : "";
  try {
    const svg = await aiDrawing({ mime: m[1] as "image/jpeg" | "image/png" | "image/webp", b64: m[2] }, notes || undefined);
    return NextResponse.json({ svg });
  } catch (e) {
    if (e instanceof AiNotConfigured)
      return NextResponse.json({ error: "AI isn't set up: add ANTHROPIC_API_KEY in Vercel → Settings → Environment Variables, then redeploy." }, { status: 503 });
    return NextResponse.json({ error: e instanceof Error ? e.message : "The AI drawing failed. Try again." }, { status: 502 });
  }
}
