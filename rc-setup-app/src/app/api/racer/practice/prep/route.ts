import { NextResponse, type NextRequest } from "next/server";
import { and, asc, desc, eq, inArray, lt, sql } from "drizzle-orm";
import { db } from "@/db";
import { parts, practicePreps, practiceSessions } from "@/db/schema";
import { currentUserId } from "@/lib/currentUser";
import { readRun, ensureSessionRow } from "@/lib/practicePins";
import { normalizePrep } from "@/lib/prep";
import { partKind } from "@/lib/partKinds";
import { getRacerSettings, myTransponder } from "@/lib/racer";

export const dynamic = "force-dynamic";
const runId = (v: string | null) => (v ?? "").replace(/[^0-9A-Za-z-]/g, "").slice(0, 80);
const str = (v: unknown, n = 80) => (typeof v === "string" ? v.slice(0, n) : null);

/**
 * GET /api/racer/practice/prep?session=&tx=&at= — this run's tire prep (or null), the prep of your latest
 * earlier run on the same transponder to start from, and your tires and tire sauces from My Parts.
 */
export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams;
  const session = runId(q.get("session"));
  const race = session.startsWith("r");
  const eventId = (q.get("event") ?? "").replace(/\D/g, "");
  const seq = Number(q.get("seq"));
  const tx = await myTransponder((q.get("tx") ?? "").replace(/\D/g, ""));
  const at = (q.get("at") ?? "").slice(0, 19);
  if (!session || !tx) return NextResponse.json({ error: "Unknown session" }, { status: 400 });
  const userId = await currentUserId();

  const when = sql`coalesce(${practiceSessions.at}, ${practiceSessions.date} || 'T00:00:00')`;
  const latestPrep = (where: ReturnType<typeof and>, order: ReturnType<typeof desc>) =>
    db
      .select({ data: practicePreps.data, at: practiceSessions.at, date: practiceSessions.date, label: practiceSessions.label })
      .from(practicePreps)
      .innerJoin(practiceSessions, eq(practiceSessions.id, practicePreps.sessionId))
      .where(and(eq(practicePreps.userId, userId), eq(practiceSessions.transponder, tx.number), where))
      .orderBy(order)
      .limit(1);
  // Start from: for a race, the latest earlier race of the event, else your latest practice prep;
  // for practice, your latest earlier practice run.
  const previous = async () => {
    if (race && eventId && Number.isFinite(seq)) {
      const [r] = await latestPrep(
        and(eq(practiceSessions.kind, "race"), eq(practiceSessions.eventId, eventId), lt(practiceSessions.seq, seq)),
        desc(practiceSessions.seq),
      );
      if (r) return r;
    }
    const [p] = await latestPrep(and(eq(practiceSessions.kind, "practice"), !race && at ? lt(when, at) : sql`true`), desc(when));
    return p;
  };

  const [[own], prev, myParts] = await Promise.all([
    db.select().from(practicePreps).where(and(eq(practicePreps.userId, userId), eq(practicePreps.sessionId, session))),
    previous(),
    db
      .select({ id: parts.id, category: parts.category, brand: parts.brand, name: parts.name, details: parts.details, qty: parts.qty })
      .from(parts)
      .where(and(eq(parts.userId, userId), inArray(parts.category, ["tires", "sauce"]), eq(parts.retired, false)))
      .orderBy(asc(parts.brand), asc(parts.name)),
  ]);
  const label = (p: (typeof myParts)[number]) => {
    const details = (p.details ?? {}) as Record<string, string>;
    const d = (partKind(p.category)?.fields ?? []).filter((f) => !f.multiline).map((f) => details[f.key]).filter(Boolean);
    return [[p.brand, p.name].filter(Boolean).join(" "), ...d].join(" · ");
  };
  const list = (c: string) =>
    myParts
      .filter((p) => p.category === c)
      .map((p) => ({ id: p.id, label: label(p), usage: ((p.details ?? {}) as Record<string, string>).usage || null }));
  return NextResponse.json({
    prep: own ? normalizePrep(own.data) : null,
    previous: prev ? { prep: normalizePrep(prev.data), at: prev.at, date: prev.date, label: prev.label } : null,
    parts: { tires: list("tires"), sauce: list("sauce") },
  });
}

/** POST { session, date, prep } — save a run's tire prep. */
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
  const data = normalizePrep(b.prep);
  await ensureSessionRow(settings.trackSlug, date, { ...run, transponder: tx.number });
  await db
    .insert(practicePreps)
    .values({ userId, sessionId: id, data })
    .onConflictDoUpdate({ target: [practicePreps.userId, practicePreps.sessionId], set: { data, updatedAt: new Date() } });
  return NextResponse.json({ ok: true });
}

/** DELETE ?session= — clear a run's prep. */
export async function DELETE(req: NextRequest) {
  const id = runId(req.nextUrl.searchParams.get("session"));
  await db.delete(practicePreps).where(and(eq(practicePreps.userId, await currentUserId()), eq(practicePreps.sessionId, id)));
  return NextResponse.json({ ok: true });
}
