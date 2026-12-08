import { NextResponse, type NextRequest } from "next/server";
import { and, asc, desc, eq, inArray, lt, sql } from "drizzle-orm";
import { db } from "@/db";
import { parts, practicePreps, practiceSessions } from "@/db/schema";
import { currentUserId } from "@/lib/currentUser";
import { ensureSessionRow } from "@/lib/practicePins";
import { normalizePrep } from "@/lib/prep";
import { partKind } from "@/lib/partKinds";
import { getRacerSettings, myTransponder } from "@/lib/racer";

export const dynamic = "force-dynamic";
const str = (v: unknown, n = 80) => (typeof v === "string" ? v.slice(0, n) : null);

/**
 * GET /api/racer/practice/prep?session=&tx=&at= — this run's tire prep (or null), the prep of your latest
 * earlier run on the same transponder to start from, and your tires and tire sauces from My Parts.
 */
export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams;
  const session = (q.get("session") ?? "").replace(/\D/g, "");
  const tx = await myTransponder((q.get("tx") ?? "").replace(/\D/g, ""));
  const at = (q.get("at") ?? "").slice(0, 19);
  if (!session || !tx) return NextResponse.json({ error: "Unknown session" }, { status: 400 });
  const userId = await currentUserId();

  const [[own], [prev], myParts] = await Promise.all([
    db.select().from(practicePreps).where(and(eq(practicePreps.userId, userId), eq(practicePreps.sessionId, session))),
    db
      .select({ data: practicePreps.data, at: practiceSessions.at, date: practiceSessions.date })
      .from(practicePreps)
      .innerJoin(practiceSessions, eq(practiceSessions.id, practicePreps.sessionId))
      .where(
        and(
          eq(practicePreps.userId, userId),
          eq(practiceSessions.transponder, tx.number),
          at ? lt(sql`coalesce(${practiceSessions.at}, ${practiceSessions.date} || 'T00:00:00')`, at) : sql`true`,
        ),
      )
      .orderBy(desc(sql`coalesce(${practiceSessions.at}, ${practiceSessions.date} || 'T00:00:00')`))
      .limit(1),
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
    previous: prev ? { prep: normalizePrep(prev.data), at: prev.at, date: prev.date } : null,
    parts: { tires: list("tires"), sauce: list("sauce") },
  });
}

/** POST { session, date, prep } — save a run's tire prep. */
export async function POST(req: NextRequest) {
  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const s = (b.session ?? {}) as Record<string, unknown>;
  const id = str(s.id, 40) ?? "";
  const date = str(b.date, 10) ?? "";
  if (!/^\d+$/.test(id) || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return NextResponse.json({ error: "Bad session" }, { status: 400 });
  const [settings, userId, tx] = await Promise.all([getRacerSettings(), currentUserId(), myTransponder(String(s.transponder ?? ""))]);
  if (!settings.trackSlug) return NextResponse.json({ error: "Pick a track first" }, { status: 400 });
  if (!tx) return NextResponse.json({ error: "That transponder isn't in your list" }, { status: 404 });
  const data = normalizePrep(b.prep);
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
    .insert(practicePreps)
    .values({ userId, sessionId: id, data })
    .onConflictDoUpdate({ target: [practicePreps.userId, practicePreps.sessionId], set: { data, updatedAt: new Date() } });
  return NextResponse.json({ ok: true });
}

/** DELETE ?session= — clear a run's prep. */
export async function DELETE(req: NextRequest) {
  const id = (req.nextUrl.searchParams.get("session") ?? "").replace(/\D/g, "");
  await db.delete(practicePreps).where(and(eq(practicePreps.userId, await currentUserId()), eq(practicePreps.sessionId, id)));
  return NextResponse.json({ ok: true });
}
