import { NextResponse, type NextRequest } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { logbookEvents } from "@/db/schema";
import { currentUserId } from "@/lib/currentUser";
import { findSaved, savePracticeDay, saveRaceEvent } from "@/lib/logbook";
import { getRacerSettings } from "@/lib/racer";
import { isUuid } from "@/lib/rows";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** GET ?kind=race | ?kind=practice&date= — whether the current event / that practice day is in your logbook. */
export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams;
  const s = await getRacerSettings();
  if (!s.trackSlug) return NextResponse.json({ saved: null });
  const kind = q.get("kind") === "practice" ? "practice" : "race";
  const saved = await findSaved(await currentUserId(), { kind, trackSlug: s.trackSlug, eventId: s.eventId, date: q.get("date") });
  return NextResponse.json({ saved });
}

/** POST { kind: "race" } saves the event the dashboard follows; { kind: "practice", date } saves that practice day. Saving again refreshes it. */
export async function POST(req: NextRequest) {
  const b = (await req.json().catch(() => ({}))) as { kind?: string; date?: string };
  const userId = await currentUserId();
  try {
    const r = b.kind === "practice" ? await savePracticeDay(userId, String(b.date ?? "")) : await saveRaceEvent(userId);
    return NextResponse.json({ ok: true, ...r });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Couldn't save" }, { status: 400 });
  }
}

/** PATCH { id, name?, notes? } — rename an entry or add notes about it. */
export async function PATCH(req: NextRequest) {
  const b = (await req.json().catch(() => ({}))) as { id?: string; name?: string; notes?: string };
  if (!b.id || !isUuid(b.id)) return NextResponse.json({ error: "Unknown entry" }, { status: 400 });
  const set: { name?: string; notes?: string | null } = {};
  if (typeof b.name === "string" && b.name.trim()) set.name = b.name.trim().slice(0, 120);
  if (typeof b.notes === "string") set.notes = b.notes.slice(0, 4000) || null;
  await db.update(logbookEvents).set(set).where(and(eq(logbookEvents.id, b.id), eq(logbookEvents.userId, await currentUserId())));
  return NextResponse.json({ ok: true });
}

/** DELETE ?id= — remove an entry from your logbook (the live data it was copied from isn't touched). */
export async function DELETE(req: NextRequest) {
  const id = req.nextUrl.searchParams.get("id") ?? "";
  if (!isUuid(id)) return NextResponse.json({ error: "Unknown entry" }, { status: 400 });
  await db.delete(logbookEvents).where(and(eq(logbookEvents.id, id), eq(logbookEvents.userId, await currentUserId())));
  return NextResponse.json({ ok: true });
}
