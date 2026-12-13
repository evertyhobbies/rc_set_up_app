import { NextResponse, type NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { summaryDrawings } from "@/db/schema";
import { currentUser, currentUserId } from "@/lib/currentUser";
import { isUuid } from "@/lib/rows";
import { readDrawingBody } from "../shared";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

/** A library drawing's image (any signed-in racer: it's shown on everyone's Summary). */
export async function GET(_req: NextRequest, { params }: Ctx) {
  const { id } = await params;
  await currentUserId();
  if (!isUuid(id)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const [d] = await db.select({ image: summaryDrawings.image, contentType: summaryDrawings.contentType }).from(summaryDrawings).where(eq(summaryDrawings.id, id));
  if (!d) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return new Response(Buffer.from(d.image, "base64"), {
    headers: { "Content-Type": d.contentType, "Cache-Control": "private, max-age=31536000, immutable" },
  });
}

/** Admin: rename, re-style, move the axles or replace the image. */
export async function POST(req: NextRequest, { params }: Ctx) {
  const { id } = await params;
  const me = await currentUser();
  if (me.role !== "admin" || !isUuid(id)) return NextResponse.json({ error: "Admins only" }, { status: 403 });
  const r = readDrawingBody((await req.json().catch(() => ({}))) as Record<string, unknown>);
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: 400 });
  const { name, ...v } = r.value;
  await db
    .update(summaryDrawings)
    .set({ ...v, ...(name ? { name } : {}), updatedAt: new Date() })
    .where(eq(summaryDrawings.id, id));
  return NextResponse.json({ ok: true });
}

/** Admin: remove it; chassis that used it go back to their family's drawing or the standard chassis. */
export async function DELETE(_req: NextRequest, { params }: Ctx) {
  const { id } = await params;
  const me = await currentUser();
  if (me.role !== "admin" || !isUuid(id)) return NextResponse.json({ error: "Admins only" }, { status: 403 });
  await db.delete(summaryDrawings).where(eq(summaryDrawings.id, id));
  return NextResponse.json({ ok: true });
}
