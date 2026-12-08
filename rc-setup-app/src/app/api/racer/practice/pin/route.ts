import { NextResponse, type NextRequest } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { practicePins } from "@/db/schema";
import { currentUserId } from "@/lib/currentUser";
import { saveVersion } from "@/lib/modelSetups";
import { ensureSessionRow, setupRefs } from "@/lib/practicePins";
import { getRacerSettings, myTransponder } from "@/lib/racer";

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
  const id = str(s.id, 40) ?? "";
  if (!/^\d+$/.test(id) || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return NextResponse.json({ error: "Bad session" }, { status: 400 });
  const [settings, userId] = await Promise.all([getRacerSettings(), currentUserId()]);
  if (!settings.trackSlug) return NextResponse.json({ error: "Pick a track first" }, { status: 400 });
  const tx = await myTransponder(String(s.transponder ?? ""));
  if (!tx) return NextResponse.json({ error: "That transponder isn't in your list" }, { status: 404 });

  const mine = and(eq(practicePins.userId, userId), eq(practicePins.sessionId, id));
  if (b.setupId === null && !b.newVersion) {
    await db.delete(practicePins).where(mine);
    return NextResponse.json({ ok: true, setupId: null });
  }
  if (!tx.carModelId) return NextResponse.json({ error: "Link a car to this transponder in Settings first" }, { status: 400 });

  let setupId: string;
  if (typeof b.newVersion === "string") {
    const v = await saveVersion(tx.carModelId, { name: b.newVersion.trim().slice(0, 80) || `Practice ${date}`, eventDate: date, track: settings.trackName ?? null });
    setupId = v.id;
  } else {
    const [ref] = await setupRefs(userId, [String(b.setupId ?? "")].filter((x) => /^[0-9a-f-]{36}$/i.test(x)));
    if (!ref || ref.carModelId !== tx.carModelId) return NextResponse.json({ error: "That version isn't one of this car's" }, { status: 400 });
    setupId = ref.id;
  }

  await ensureSessionRow(settings.trackSlug, date, {
    id,
    transponder: tx.number,
    at: str(s.at, 19),
    driver: str(s.driver) ?? "",
    className: str(s.className) ?? "",
    laps: Math.max(0, Math.round(Number(s.laps) || 0)),
    length: str(s.length, 12),
    fast: str(s.fast, 12),
    avg: str(s.avg, 12),
  });
  await db
    .insert(practicePins)
    .values({ userId, sessionId: id, setupId })
    .onConflictDoUpdate({ target: [practicePins.userId, practicePins.sessionId], set: { setupId, createdAt: new Date() } });
  return NextResponse.json({ ok: true, setupId });
}
