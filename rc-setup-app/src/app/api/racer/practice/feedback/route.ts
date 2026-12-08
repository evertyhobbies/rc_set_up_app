import { NextResponse, type NextRequest } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { practiceFeedback } from "@/db/schema";
import { currentUserId } from "@/lib/currentUser";
import { normalizeFeedback } from "@/lib/feedback";
import { readRun, ensureSessionRow } from "@/lib/practicePins";
import { getRacerSettings, myTransponder } from "@/lib/racer";

export const dynamic = "force-dynamic";
const runId = (v: string | null) => (v ?? "").replace(/[^0-9A-Za-z-]/g, "").slice(0, 80);
const str = (v: unknown, n = 80) => (typeof v === "string" ? v.slice(0, n) : null);

/** GET ?session= — this run's feedback, or null. */
export async function GET(req: NextRequest) {
  const id = runId(req.nextUrl.searchParams.get("session"));
  if (!id) return NextResponse.json({ error: "Unknown session" }, { status: 400 });
  const [row] = await db
    .select()
    .from(practiceFeedback)
    .where(and(eq(practiceFeedback.userId, await currentUserId()), eq(practiceFeedback.sessionId, id)));
  return NextResponse.json({ feedback: row ? normalizeFeedback(row.data) : null });
}

/** POST { session, date, feedback } — save how a run felt. */
export async function POST(req: NextRequest) {
  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const s = (b.session ?? {}) as Record<string, unknown>;
  const run = readRun(b.session);
  const id = run?.id ?? "";
  const date = str(b.date, 10) ?? "";
  if (!run || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return NextResponse.json({ error: "Bad session" }, { status: 400 });
  const [settings, userId, tx] = await Promise.all([getRacerSettings(), currentUserId(), myTransponder(String(s.transponder ?? ""))]);
  if (!settings.trackSlug) return NextResponse.json({ error: "Pick a track first" }, { status: 400 });
  if (!tx) return NextResponse.json({ error: "That transponder isn't in your list" }, { status: 404 });
  const data = normalizeFeedback(b.feedback);
  await ensureSessionRow(settings.trackSlug, date, { ...run, transponder: tx.number });
  await db
    .insert(practiceFeedback)
    .values({ userId, sessionId: id, data })
    .onConflictDoUpdate({ target: [practiceFeedback.userId, practiceFeedback.sessionId], set: { data, updatedAt: new Date() } });
  return NextResponse.json({ ok: true });
}

/** DELETE ?session= — clear a run's feedback. */
export async function DELETE(req: NextRequest) {
  const id = runId(req.nextUrl.searchParams.get("session"));
  await db.delete(practiceFeedback).where(and(eq(practiceFeedback.userId, await currentUserId()), eq(practiceFeedback.sessionId, id)));
  return NextResponse.json({ ok: true });
}
