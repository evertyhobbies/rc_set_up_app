import { NextResponse } from "next/server";
import { and, desc, eq, lte, sql } from "drizzle-orm";
import { db } from "@/db";
import { practiceDays } from "@/db/schema";
import { getRacerSettings } from "@/lib/racer";
import { eventDays } from "@/lib/insights";

export const dynamic = "force-dynamic";

/**
 * GET /api/racer/days — the days the Racer Dashboard shows: the racer's picked days, else the event's own
 * days (listed date through its last race), else the latest practice day. Plus the event's race days.
 */
export async function GET() {
  const s = await getRacerSettings();
  if (!s.trackSlug) return NextResponse.json({ error: "Pick a track first" }, { status: 400 });
  const ev = s.eventId ? await eventDays(s.trackSlug, s.eventId, s.eventDate).catch(() => null) : null;
  const picked = (s.joinDays ?? "").split(",").filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d));
  let selected = picked.length ? picked : (ev?.days ?? []);
  if (!selected.length) {
    const today = new Date(Date.now() - 6 * 3600e3).toISOString().slice(0, 10);
    const [last] = await db
      .select({ date: practiceDays.date })
      .from(practiceDays)
      .where(and(eq(practiceDays.trackSlug, s.trackSlug), lte(practiceDays.date, today), sql`${practiceDays.sessions} > 0`))
      .orderBy(desc(practiceDays.date))
      .limit(1);
    selected = [last?.date ?? today];
  }
  return NextResponse.json({ selected: [...new Set(selected)].sort(), eventDays: ev?.days ?? [], raceDays: ev?.raceDays ?? [] });
}
