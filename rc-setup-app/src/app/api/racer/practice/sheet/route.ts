import { NextResponse, type NextRequest } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { setups } from "@/db/schema";
import { currentUserId } from "@/lib/currentUser";
import { getGarageCar } from "@/lib/garage";
import { loadCustomAreas, setupValueMap } from "@/lib/customSheet";
import { getDrawing } from "@/lib/drawing";
import { findMaster } from "@/lib/modelSetups";
import { isUuid } from "@/lib/rows";
import { templateForModel } from "@/lib/templates";
import { loadExtras } from "@/lib/summaryExtras";

export const dynamic = "force-dynamic";

/**
 * GET /api/racer/practice/sheet?car=&from= — a garage car's custom setup sheet with the values of one of your
 * setups (a saved version, or the master when `from` is left out), to start a new version from.
 */
export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams;
  const from = q.get("from") ?? "";
  const car = await getGarageCar(q.get("car") ?? "");
  if (!car) return NextResponse.json({ error: "Unknown car" }, { status: 404 });
  const model = car.chassisId;
  const template = await templateForModel(model);
  if (!template.custom) return NextResponse.json({ custom: false });

  const userId = await currentUserId();
  let base: { id: string; label: string } | null = null;
  if (isUuid(from)) {
    const [s] = await db.select().from(setups).where(and(eq(setups.id, from), eq(setups.userId, userId), eq(setups.garageCarId, car.id)));
    if (s) base = { id: s.id, label: s.versionNo ? `v${s.versionNo} · ${s.name}` : "Master" };
  }
  if (!base) {
    const m = await findMaster(car.id);
    if (m) base = { id: m.id, label: "Master" };
  }
  const [areas, drawing, values] = await Promise.all([loadCustomAreas(template.id), getDrawing(model), base ? setupValueMap(base.id) : Promise.resolve({})]);
  return NextResponse.json({ custom: true, areas, drawing, values, base, extras: await loadExtras(template, userId, car.id) });
}
