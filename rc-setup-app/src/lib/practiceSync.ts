import { and, asc, eq, gte, inArray, isNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { practiceDays, practiceMonths, practiceSessions } from "@/db/schema";
import { lapSeconds } from "./lapTime";
import { fetchPracticeDates, fetchPracticeDetail, fetchPracticeSessions } from "./liverc";

/** A day is final once it's well past (LiveRC dates are track-local). */
function finalDate(date: string) {
  return date < new Date(Date.now() - 36 * 3600 * 1000).toISOString().slice(0, 10);
}

export async function pool<T>(items: T[], n: number, fn: (x: T) => Promise<void>) {
  let i = 0;
  await Promise.all(
    Array.from({ length: Math.min(n, items.length) }, async () => {
      while (i < items.length) await fn(items[i++]);
    }),
  );
}

export type SyncProgress = {
  done: boolean;
  monthsTarget: number;
  oldestMonth: string | null;
  availableMonths: number; // how many months of practice the track has on LiveRC
  daysTotal: number;
  daysScanned: number;
  sessions: number;
  detailsPending: number;
};

/**
 * One bounded step of syncing practice history for a track: month calendars, then
 * day session lists (saving the racer's sessions and each class's best lap), then
 * session details (laps). Call repeatedly until `done`. `budget` caps LiveRC requests.
 */
export async function syncStep(slug: string, txs: string[], monthsBack: number, budget = 24): Promise<SyncProgress> {
  const want = [...new Set(txs)].sort();
  const txKey = want.join(",");
  let used = 0;

  // 1) Which months exist (newest first), and their practice days
  const home = await fetchPracticeDates(slug, null);
  used++;
  const months = home.months.map((m) => m.value).slice(0, monthsBack);
  const thisMonth = home.month;
  const known = months.length
    ? await db.select().from(practiceMonths).where(and(eq(practiceMonths.trackSlug, slug), inArray(practiceMonths.month, months)))
    : [];
  const stale = months.filter((m) => {
    const k = known.find((x) => x.month === m);
    if (!k) return true;
    if (k.complete) return false;
    return Date.now() - k.fetchedAt.getTime() > 10 * 60 * 1000;
  });
  const monthJobs = stale.slice(0, Math.max(0, budget - used));
  used += monthJobs.length;
  await pool(monthJobs, 4, async (m) => {
    const cal = m === thisMonth ? home : await fetchPracticeDates(slug, m);
    for (const d of cal.dates) {
      await db
        .insert(practiceDays)
        .values({ trackSlug: slug, date: d.date, sessions: d.sessions })
        .onConflictDoUpdate({ target: [practiceDays.trackSlug, practiceDays.date], set: { sessions: d.sessions } });
    }
    const complete = m < (thisMonth ?? "") && cal.dates.length >= 0;
    await db
      .insert(practiceMonths)
      .values({ trackSlug: slug, month: m, complete, fetchedAt: new Date() })
      .onConflictDoUpdate({ target: [practiceMonths.trackSlug, practiceMonths.month], set: { complete, fetchedAt: new Date() } });
  });

  // 2) Days to scan: never scanned, scanned for fewer transponders, or not final yet
  const oldest = months[months.length - 1] ?? null;
  const days = oldest
    ? await db
        .select()
        .from(practiceDays)
        .where(and(eq(practiceDays.trackSlug, slug), gte(practiceDays.date, `${oldest}-01`)))
        .orderBy(sql`${practiceDays.date} desc`)
    : [];
  const needs = days.filter((d) => {
    if (!d.scannedAt) return true;
    if (d.classField == null && d.sessions > 0) return true; // scanned before class fields were kept
    if (d.scannedTx !== txKey && !want.every((t) => d.scannedTx.split(",").includes(t))) return true;
    if (!d.complete) return Date.now() - d.scannedAt.getTime() > 2 * 60 * 1000;
    return false;
  });
  const dayJobs = needs.slice(0, Math.max(0, budget - used));
  used += dayJobs.length;
  await pool(dayJobs, 5, async (d) => {
    const list = await fetchPracticeSessions(slug, d.date, !finalDate(d.date));
    const classBest: Record<string, { fast: string; driver: string }> = {};
    for (const s of list) {
      if (!s.fast || !s.className) continue;
      const cur = classBest[s.className];
      if (!cur || lapSeconds(s.fast) < lapSeconds(cur.fast)) classBest[s.className] = { fast: s.fast, driver: s.driver };
    }
    // Every driver's best fast and average lap per class (for comparing with the field)
    const field: Record<string, Record<string, { driver: string; fast: string | null; avg: string | null; runs: number }>> = {};
    for (const s of list) {
      if (!s.className || !s.driver) continue;
      const k = s.driver.toUpperCase();
      const byDriver = (field[s.className] ??= {});
      const cur = (byDriver[k] ??= { driver: s.driver, fast: null, avg: null, runs: 0 });
      cur.runs++;
      if (s.fast && (!cur.fast || lapSeconds(s.fast) < lapSeconds(cur.fast))) cur.fast = s.fast;
      if (s.avg && (!cur.avg || lapSeconds(s.avg) < lapSeconds(cur.avg))) cur.avg = s.avg;
    }
    const classField = Object.fromEntries(Object.entries(field).map(([c, m]) => [c, Object.values(m)]));
    for (const s of list.filter((x) => want.includes(x.transponder))) {
      const row = {
        trackSlug: slug,
        transponder: s.transponder,
        date: d.date,
        at: s.at,
        driver: s.driver,
        className: s.className,
        laps: s.laps,
        length: s.length,
        fast: s.fast,
        avg: s.avg,
      };
      // Sessions on a day that's still going may grow: refetch their laps
      const set = finalDate(d.date) ? row : { ...row, detail: null };
      await db.insert(practiceSessions).values({ id: s.id, ...row }).onConflictDoUpdate({ target: practiceSessions.id, set });
    }
    await db
      .update(practiceDays)
      .set({ scannedAt: new Date(), complete: finalDate(d.date), classBest, classField, scannedTx: txKey, sessions: list.length })
      .where(and(eq(practiceDays.trackSlug, slug), eq(practiceDays.date, d.date)));
  });

  // 3) Lap details for the racer's sessions (newest first)
  const pending = want.length
    ? await db
        .select({ id: practiceSessions.id, date: practiceSessions.date })
        .from(practiceSessions)
        .where(and(eq(practiceSessions.trackSlug, slug), eq(practiceSessions.kind, "practice"), inArray(practiceSessions.transponder, want), isNull(practiceSessions.detail)))
        .orderBy(sql`${practiceSessions.date} desc`)
    : [];
  const detailJobs = pending.slice(0, Math.max(0, budget - used));
  await pool(detailJobs, 5, async (p) => {
    const d = await fetchPracticeDetail(slug, p.id).catch(() => null);
    if (d) {
      await db.update(practiceSessions).set({ detail: d }).where(eq(practiceSessions.id, p.id));
    }
  });

  // Progress
  const daysInRange = oldest ? days.length : 0;
  const scanned = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(practiceDays)
    .where(and(eq(practiceDays.trackSlug, slug), gte(practiceDays.date, `${oldest ?? "9999"}-01`), sql`${practiceDays.scannedAt} is not null`));
  const counts = want.length
    ? await db
        .select({ n: sql<number>`count(*)::int`, pend: sql<number>`count(*) filter (where ${practiceSessions.detail} is null)::int` })
        .from(practiceSessions)
        .where(and(eq(practiceSessions.trackSlug, slug), eq(practiceSessions.kind, "practice"), inArray(practiceSessions.transponder, want)))
    : [{ n: 0, pend: 0 }];
  const remainingWork = stale.length - monthJobs.length + (needs.length - dayJobs.length) + (pending.length - detailJobs.length);
  return {
    done: remainingWork <= 0 && monthJobs.length === 0 && dayJobs.length === 0 && detailJobs.length === 0,
    monthsTarget: months.length,
    oldestMonth: oldest,
    availableMonths: home.months.length,
    daysTotal: daysInRange,
    daysScanned: scanned[0]?.n ?? 0,
    sessions: counts[0]?.n ?? 0,
    detailsPending: counts[0]?.pend ?? 0,
  };
}

/** Stored practice sessions for one transponder at a track, oldest first, with each day's class best. */
export async function practiceHistory(slug: string, tx: string) {
  const sessions = await db
    .select()
    .from(practiceSessions)
    .where(and(eq(practiceSessions.trackSlug, slug), eq(practiceSessions.kind, "practice"), eq(practiceSessions.transponder, tx)))
    .orderBy(asc(practiceSessions.date), asc(practiceSessions.at));
  const dates = [...new Set(sessions.map((s) => s.date))];
  const days = dates.length
    ? await db.select().from(practiceDays).where(and(eq(practiceDays.trackSlug, slug), inArray(practiceDays.date, dates)))
    : [];
  const classBest: Record<string, Record<string, { fast: string; driver: string }>> = {};
  for (const d of days) classBest[d.date] = d.classBest as Record<string, { fast: string; driver: string }>;
  // Every practice day at the track we know about (for the calendar)
  const trackDays = await db
    .select({ date: practiceDays.date, sessions: practiceDays.sessions })
    .from(practiceDays)
    .where(and(eq(practiceDays.trackSlug, slug), sql`${practiceDays.sessions} > 0`));
  return { sessions, classBest, trackDays };
}
