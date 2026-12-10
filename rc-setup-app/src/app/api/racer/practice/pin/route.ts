import { NextResponse, type NextRequest } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { practicePins } from "@/db/schema";
import { currentUserId } from "@/lib/currentUser";
import { createVersion, ensureMaster, saveVersion } from "@/lib/modelSetups";
import { setupValues } from "@/db/schema";
import { loadCustomAreas } from "@/lib/customSheet";
import { wheelsOf } from "@/lib/customAreas";
import { templateForCar } from "@/lib/templates";
import { parseGearing } from "@/lib/gearing";
import { extraFieldIds, parseBlocks } from "@/lib/summaryBlocks";
import { readRun, ensureSessionRow, setupRefs } from "@/lib/practicePins";
import { getRacerSettings, myTransponder } from "@/lib/racer";
import { carsOnDate } from "@/lib/transponderCars";
import { getGarageCar } from "@/lib/garage";

export const dynamic = "force-dynamic";

const str = (v: unknown, n = 80) => (typeof v === "string" ? v.slice(0, n) : null);

/**
 * POST /api/racer/practice/pin — set the setup a practice session ran on.
 * { session, date, setupId } attaches a saved version; { session, date, newVersion: "name" } saves the
 * master as a new version and attaches it; { session, date, setupId: null } goes back to carrying over.
 */
export async function POST(req: NextRequest) {
  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const s = (b.session ?? {}) as Record<string, unknown>;
  const date = str(b.date, 10) ?? "";
  const run = readRun(b.session);
  const id = run?.id ?? "";
  if (!run || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return NextResponse.json({ error: "Bad session" }, { status: 400 });
  const [settings, userId] = await Promise.all([getRacerSettings(), currentUserId()]);
  if (!settings.trackSlug) return NextResponse.json({ error: "Pick a track first" }, { status: 400 });
  const tx = await myTransponder(String(s.transponder ?? ""));
  if (!tx) return NextResponse.json({ error: "That transponder isn't in your list" }, { status: 404 });

  const mine = and(eq(practicePins.userId, userId), eq(practicePins.sessionId, id));
  if (b.setupId === null && !b.newVersion) {
    await db.delete(practicePins).where(mine);
    return NextResponse.json({ ok: true, setupId: null });
  }
  // The car the chip was in on that day
  const carId = (await carsOnDate(userId, date))[tx.number] ?? null;
  const car = carId ? await getGarageCar(carId, userId) : null;
  if (!car) return NextResponse.json({ error: "Pick the car this transponder was in that day first" }, { status: 400 });

  let setupId: string;
  const meta = { name: typeof b.newVersion === "string" ? b.newVersion.trim().slice(0, 80) || `Practice ${date}` : "", eventDate: date, track: settings.trackName ?? null };
  if (typeof b.newVersion === "string" && b.values && typeof b.values === "object") {
    // A new version from the sheet edited on the dashboard
    const rows = await sheetRows(car, b.values as Record<string, unknown>);
    if ("error" in rows) return NextResponse.json({ error: rows.error }, { status: 400 });
    const v = await createVersion(car.id, meta);
    if (rows.list.length) await db.insert(setupValues).values(rows.list.map((r) => ({ ...r, setupId: v.id })));
    if (b.updateMaster !== false) {
      const master = await ensureMaster(car.id);
      await db.delete(setupValues).where(eq(setupValues.setupId, master.id));
      if (rows.list.length) await db.insert(setupValues).values(rows.list.map((r) => ({ ...r, setupId: master.id })));
    }
    setupId = v.id;
  } else if (typeof b.newVersion === "string") {
    const v = await saveVersion(car.id, meta);
    setupId = v.id;
  } else {
    const [ref] = await setupRefs(userId, [String(b.setupId ?? "")].filter((x) => /^[0-9a-f-]{36}$/i.test(x)));
    if (!ref || ref.carId !== car.id) return NextResponse.json({ error: "That version isn't one of this car's" }, { status: 400 });
    setupId = ref.id;
  }

  await ensureSessionRow(settings.trackSlug, date, { ...run, transponder: tx.number });
  await db
    .insert(practicePins)
    .values({ userId, sessionId: id, setupId })
    .onConflictDoUpdate({ target: [practicePins.userId, practicePins.sessionId], set: { setupId, createdAt: new Date() } });
  return NextResponse.json({ ok: true, setupId });
}

type Corner = "FL" | "FR" | "RL" | "RR" | "L" | "R";

/** Validate "fieldId|corner" → value against the car's custom sheet (each field only on its own wheels). */
async function sheetRows(car: { chassisId: string; templateId: string | null }, values: Record<string, unknown>) {
  const template = await templateForCar(car);
  if (!template.custom) return { error: "This car's setup sheet is a PDF; edit the master instead" } as const;
  const allowed = new Map<string, (Corner | "")[]>();
  for (const a of await loadCustomAreas(template.id))
    for (const f of a.fields) {
      const ws = wheelsOf(a.key, f.side);
      allowed.set(f.id, ws.length ? ws : [""]);
    }
  // The Gearing block's values too
  for (const id of extraFieldIds({ gearing: parseGearing(template.gearing), blocks: parseBlocks(template.blocks) })) allowed.set(id, [""]);
  const list: { fieldId: string; corner: Corner | null; value: string }[] = [];
  for (const [k, raw] of Object.entries(values).slice(0, 500)) {
    const [fieldId, corner = ""] = k.split("|");
    const value = String(raw ?? "").trim().slice(0, 120);
    if (!value) continue;
    if (!allowed.get(fieldId)?.includes(corner as Corner | "")) continue;
    list.push({ fieldId, corner: (corner || null) as Corner | null, value });
  }
  return { list } as const;
}
