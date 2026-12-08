import { NextResponse, type NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { modelDrawings } from "@/db/schema";
import { canEditModel, canSeeModel } from "@/lib/currentUser";
import { isUuid } from "@/lib/rows";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };
const TYPES = ["image/png", "image/webp"];
const MAX_BYTES = 3 * 1024 * 1024;
const frac = (n: unknown, d: number) => (typeof n === "number" && n >= 0 && n <= 1 ? n : d);

/** The model's Summary drawing image. */
export async function GET(_req: NextRequest, { params }: Ctx) {
  const { id } = await params;
  if (!isUuid(id) || !(await canSeeModel(id))) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const [d] = await db.select().from(modelDrawings).where(eq(modelDrawings.carModelId, id));
  if (!d) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return new Response(Buffer.from(d.image, "base64"), {
    headers: { "Content-Type": d.contentType, "Cache-Control": "private, max-age=31536000, immutable" },
  });
}

/** Save (or replace) the drawing, or just move the axle lines when no image is sent. */
export async function POST(req: NextRequest, { params }: Ctx) {
  const { id } = await params;
  if (!isUuid(id) || !(await canEditModel(id))) return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const frontAxle = frac(b.frontAxle, 0.23);
  const rearAxle = frac(b.rearAxle, 0.8);
  if (frontAxle >= rearAxle) return NextResponse.json({ error: "The front axle must be above the rear axle" }, { status: 400 });
  const style = b.style === "original" ? "original" : "line";

  if (typeof b.image !== "string") {
    await db.update(modelDrawings).set({ frontAxle, rearAxle, style, updatedAt: new Date() }).where(eq(modelDrawings.carModelId, id));
    return NextResponse.json({ ok: true });
  }
  const m = b.image.match(/^data:(image\/(?:png|webp));base64,([A-Za-z0-9+/=]+)$/);
  if (!m || !TYPES.includes(m[1])) return NextResponse.json({ error: "Send a PNG or WebP image" }, { status: 400 });
  if (m[2].length * 0.75 > MAX_BYTES) return NextResponse.json({ error: "Drawing is too large" }, { status: 400 });
  const width = Math.round(Number(b.width)), height = Math.round(Number(b.height));
  if (!(width > 0 && height > 0 && width <= 4000 && height <= 4000)) return NextResponse.json({ error: "Bad size" }, { status: 400 });
  const row = { image: m[2], contentType: m[1], width, height, style, frontAxle, rearAxle, updatedAt: new Date() };
  await db
    .insert(modelDrawings)
    .values({ carModelId: id, ...row })
    .onConflictDoUpdate({ target: modelDrawings.carModelId, set: row });
  return NextResponse.json({ ok: true });
}

export async function DELETE(_req: NextRequest, { params }: Ctx) {
  const { id } = await params;
  if (!isUuid(id) || !(await canEditModel(id))) return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  await db.delete(modelDrawings).where(eq(modelDrawings.carModelId, id));
  return NextResponse.json({ ok: true });
}
