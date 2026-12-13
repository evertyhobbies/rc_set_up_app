import { NextResponse, type NextRequest } from "next/server";
import { canSeeModel } from "@/lib/currentUser";
import { getDrawing } from "@/lib/drawing";
import { isUuid } from "@/lib/rows";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

/** Old per-chassis drawing address: sends you to the drawing the chassis uses now (lib/drawing). */
export async function GET(req: NextRequest, { params }: Ctx) {
  const { id } = await params;
  if (!isUuid(id) || !(await canSeeModel(id))) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const d = await getDrawing(id);
  if (!d) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.redirect(new URL(d.url, req.url));
}
