import { NextResponse, type NextRequest } from "next/server";
import { currentUser } from "@/lib/currentUser";
import { aiDrawing, AiNotConfigured, geminiDrawing } from "@/lib/ai";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/**
 * Admin: a photo of a chassis → a clean top-down line drawing for the Summary drawing editor. With GEMINI_API_KEY
 * set it's Google's Gemini image model (a detailed picture); otherwise Claude draws it as SVG.
 */
export async function POST(req: NextRequest) {
  const me = await currentUser();
  if (me.role !== "admin") return NextResponse.json({ error: "Admins only" }, { status: 403 });
  const b = (await req.json().catch(() => ({}))) as { image?: unknown; notes?: unknown };
  const m = typeof b.image === "string" ? b.image.match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/) : null;
  if (!m) return NextResponse.json({ error: "Send a JPG, PNG or WebP photo" }, { status: 400 });
  if (m[2].length * 0.75 > 5 * 1024 * 1024) return NextResponse.json({ error: "Photo is too large" }, { status: 400 });
  const notes = typeof b.notes === "string" ? b.notes.trim().slice(0, 500) || undefined : undefined;
  const photo = { mime: m[1] as "image/jpeg" | "image/png" | "image/webp", b64: m[2] };
  try {
    if (process.env.GEMINI_API_KEY) {
      const img = await geminiDrawing(photo, notes);
      return NextResponse.json({ image: `data:${img.mime};base64,${img.b64}`, by: "Gemini" });
    }
    return NextResponse.json({ svg: await aiDrawing(photo, notes), by: "Claude" });
  } catch (e) {
    if (e instanceof AiNotConfigured)
      return NextResponse.json(
        { error: "AI isn't set up: add GEMINI_API_KEY (or ANTHROPIC_API_KEY) in Vercel → Settings → Environment Variables, then redeploy." },
        { status: 503 },
      );
    return NextResponse.json({ error: e instanceof Error ? e.message : "The AI drawing failed. Try again." }, { status: 502 });
  }
}
