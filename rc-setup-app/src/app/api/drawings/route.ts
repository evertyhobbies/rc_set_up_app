import { NextResponse, type NextRequest } from "next/server";
import { db } from "@/db";
import { summaryDrawings } from "@/db/schema";
import { currentUser } from "@/lib/currentUser";
import { readDrawingBody } from "./shared";

export const dynamic = "force-dynamic";

/** Admin: add a drawing to the library. */
export async function POST(req: NextRequest) {
  const me = await currentUser();
  if (me.role !== "admin") return NextResponse.json({ error: "Admins only" }, { status: 403 });
  const r = readDrawingBody((await req.json().catch(() => ({}))) as Record<string, unknown>);
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: 400 });
  const v = r.value;
  if (!("image" in v) || !v.image) return NextResponse.json({ error: "Upload a drawing" }, { status: 400 });
  if (!v.name) return NextResponse.json({ error: "Give the drawing a name" }, { status: 400 });
  const [row] = await db
    .insert(summaryDrawings)
    .values({ name: v.name, image: v.image, contentType: v.contentType, width: v.width, height: v.height, style: v.style, frontAxle: v.frontAxle, rearAxle: v.rearAxle })
    .returning({ id: summaryDrawings.id });
  return NextResponse.json({ ok: true, id: row.id });
}
