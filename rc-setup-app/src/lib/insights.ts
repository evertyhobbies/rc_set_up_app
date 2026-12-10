import "server-only";
import { and, asc, between, eq, gte, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { practiceDays, practiceMonths, practiceSessions } from "@/db/schema";
import { lapSeconds } from "./lapTime";
import {
  fetchEventPage,
  fetchHeatSheet,
  fetchRaceStats,
  type HsRace,
  type PracticeDetail,
  type RacerStat,
} from "./liverc";
import { pool } from "./practiceSync";

/**
 * Racer Dashboard insights: your runs (practice sessions and race rounds) over a joined range of days,
 * each with the stats LiveRC gives, plus the rest of your class to compare with.
 * Race rounds carry every driver's full stats; practice days carry each driver's best fast and average lap.
 */

export type Stat = {
  best: number;
  top5: number;
  avg: number;
  top3: number;
  cons: number;
  laps: number;
};
export type Run = {
  key: string;
  tx: string;
  date: string;
  at: string | null;
  kind: "practice" | "race";
  label: string; // "Dec 3 · 2:14 PM", "Q1", "A-Main"
  className: string | null;
  me: Stat;
  field: { driver: string; s: Stat }[]; // the rest of the class (not you)
};
export type Insights = {
  // base: the event's own days (first to last race), the view before any joining
  range: {
    from: string;
    to: string;
    eventDate: string | null;
    baseFrom: string;
    baseTo: string;
    days: string[]; // the days shown (practice days needn't be next to each other)
    joined: boolean; // days differ from the event's own
  };
  suggest: { days: string[]; label: string } | null;
  // For the day picker: your practice runs per day, practice sessions at the track, the event's race days
  calendar: { mine: Record<string, number>; track: Record<string, number>; race: string[] };
  needsSync: boolean;
  runs: Run[];
  warnings: string[];
};

const NAN: Stat = {
  best: NaN,
  top5: NaN,
  avg: NaN,
  top3: NaN,
  cons: NaN,
  laps: 0,
};
const num = (v: string | null | undefined) => (v ? parseFloat(v) : NaN);
const fmtDay = (d: string) =>
  new Date(`${d}T12:00:00`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });
const addDays = (d: string, n: number) =>
  new Date(Date.parse(`${d}T12:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
const today = () =>
  new Date(Date.now() - 6 * 3600e3).toISOString().slice(0, 10); // close to track-local

function fromRacer(r: RacerStat): Stat {
  return {
    best: lapSeconds(r.fast),
    top5: lapSeconds(r.top5),
    avg: lapSeconds(r.avg),
    top3: lapSeconds(r.top3),
    cons: num(r.consistency),
    laps: r.laps,
  };
}

/** "Qualifier Round 2" → "Q2"; mains use the heat name ("A-Main"). */
function roundLabel(round: string, heat: string | null) {
  if (/main/i.test(round) || (heat && /main/i.test(heat)))
    return heat ?? "Main";
  const q = round.match(/qualif\w*\s*round\s*(\d+)/i);
  if (q) return `Q${q[1]}`;
  const p = round.match(/practice\s*round\s*(\d+)/i);
  if (p) return `P${p[1]}`;
  return round.replace(/\s*round\s*/i, " R");
}

/** The days shown: the joined range if set, else the event's days (its listed date through its last race). */
export function rangeOf(
  s: { eventDate: string | null; joinFrom: string | null; joinTo: string | null },
  lastRaceDay?: string | null,
) {
  const baseFrom = s.eventDate ?? today();
  const baseTo = lastRaceDay && lastRaceDay > baseFrom ? lastRaceDay : baseFrom;
  const from = s.joinFrom ?? baseFrom;
  const to = s.joinTo ?? baseTo;
  return { ...(from <= to ? { from, to } : { from: to, to: from }), baseFrom, baseTo };
}

export async function buildInsights(opts: {
  slug: string;
  eventId: string | null;
  eventDate: string | null;
  joinFrom: string | null;
  joinTo: string | null;
  joinDays?: string | null;
  txs: string[];
}): Promise<Insights> {
  const { slug, eventId, eventDate, txs } = opts;
  const warnings: string[] = [];
  const runs: Run[] = [];
  // The event page says when each race ran: races can be days after the event's listed date
  let page: Awaited<ReturnType<typeof fetchEventPage>> | null = null;
  if (eventId)
    page = await fetchEventPage(slug, eventId).catch((e) => {
      warnings.push(`Couldn't read the race from LiveRC (${e instanceof Error ? e.message : "error"}).`);
      return null;
    });
  const raceDays = (page?.completed ?? [])
    .map((c) => c.at?.slice(0, 10))
    .filter((d): d is string => !!d)
    .sort();
  const r0 = rangeOf(opts, raceDays[raceDays.length - 1] ?? null);
  const { baseFrom, baseTo } = r0;
  const picked = (opts.joinDays ?? "")
    .split(",")
    .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))
    .sort();
  const datesBetween = (a: string, b: string) => {
    const out: string[] = [];
    for (let d = a; d <= b && out.length < 400; d = addDays(d, 1)) out.push(d);
    return out;
  };
  const shown = picked.length ? [...new Set(picked)] : datesBetween(r0.from, r0.to);
  const from = shown[0];
  const to = shown[shown.length - 1];
  const inSel = (d: string) => shown.includes(d);
  const baseDays = datesBetween(baseFrom, baseTo);
  const range = {
    from,
    to,
    eventDate,
    baseFrom,
    baseTo,
    days: shown,
    joined: shown.join(",") !== baseDays.join(","),
  };
  const calendar = await calendarOf(slug, txs, [...new Set(raceDays)]);
  if (!txs.length) return { range, suggest: null, calendar, needsSync: false, runs, warnings };

  // ---- Practice: your stored sessions in the range, and each day's class field
  const sessions = await db
    .select()
    .from(practiceSessions)
    .where(
      and(
        eq(practiceSessions.trackSlug, slug),
        eq(practiceSessions.kind, "practice"),
        inArray(practiceSessions.transponder, txs),
        between(practiceSessions.date, from, to),
      ),
    )
    .orderBy(asc(practiceSessions.date), asc(practiceSessions.at))
    .then((xs) => xs.filter((x) => inSel(x.date)));
  const days = await db
    .select()
    .from(practiceDays)
    .where(
      and(
        eq(practiceDays.trackSlug, slug),
        between(practiceDays.date, from, to),
      ),
    );
  const fieldOf = new Map(
    days.map((d) => [
      d.date,
      (d.classField ?? {}) as Record<
        string,
        {
          driver: string;
          fast: string | null;
          avg: string | null;
          runs: number;
        }[]
      >,
    ]),
  );
  const myNames = new Set(
    sessions.map((s) => (s.driver ?? "").toUpperCase()).filter(Boolean),
  );
  for (const s of sessions) {
    const d = s.detail as PracticeDetail | null;
    const me: Stat = {
      best: lapSeconds(s.fast ?? d?.fastest),
      top5: lapSeconds(d?.top5),
      avg: lapSeconds(s.avg ?? d?.avg),
      top3: lapSeconds(d?.top3),
      cons: num(d?.consistency),
      laps: s.laps || d?.laps || 0,
    };
    const time = s.at
      ? new Date(`${s.at}`).toLocaleTimeString("en-US", {
          hour: "numeric",
          minute: "2-digit",
        })
      : "";
    const cls = s.className ? (fieldOf.get(s.date)?.[s.className] ?? []) : [];
    runs.push({
      key: `p:${s.id}`,
      tx: s.transponder,
      date: s.date,
      at: s.at,
      kind: "practice",
      label: `${fmtDay(s.date)}${time ? ` · ${time}` : ""}`,
      className: s.className,
      me,
      field: cls
        .filter((x) => !myNames.has(x.driver.toUpperCase()))
        .map((x) => ({
          driver: x.driver,
          s: { ...NAN, best: lapSeconds(x.fast), avg: lapSeconds(x.avg) },
        })),
    });
  }
  // Practice days in range LiveRC has that aren't fully read yet
  const months = [...new Set([from.slice(0, 7), to.slice(0, 7)])];
  const knownMonths = await db
    .select({ month: practiceMonths.month })
    .from(practiceMonths)
    .where(
      and(
        eq(practiceMonths.trackSlug, slug),
        inArray(practiceMonths.month, months),
      ),
    );
  const needsSync =
    knownMonths.length < months.length ||
    days.some((d) => d.sessions > 0 && (!d.scannedAt || d.classField == null));

  // ---- Race: the event's rounds for your transponders, with your class in each round
  if (page) {
    try {
      const sheets = await Promise.all(
        page.heatSheets.slice(0, 16).map(async (h) => ({ ref: h, races: await fetchHeatSheet(slug, h.id).catch(() => [] as HsRace[]) })),
      );
      // The race's own result id links it to when it finished
      const finished = new Map(page.completed.map((c) => [c.id, c.at]));
      const ranAt = (r: HsRace) => (r.resultId ? (finished.get(r.resultId) ?? null) : null);
      const want = new Set(txs);
      type Mine = { tx: string; driver: string; round: string; order: number; race: HsRace; at: string | null; classRaces: HsRace[] };
      const mine: Mine[] = [];
      for (const { ref, races } of sheets)
        for (const r of races)
          for (const d of r.drivers)
            if (want.has(d.transponder) && r.status === "complete" && r.resultId) {
              const at = ranAt(r);
              const day = at?.slice(0, 10) ?? baseTo;
              if (!inSel(day)) continue;
              const isMain = /main/i.test(ref.name) || /main/i.test(r.heat ?? "");
              mine.push({
                tx: d.transponder,
                driver: d.driver,
                round: ref.name,
                order: ref.order * 100 + r.raceNo,
                race: r,
                at,
                // Qualifiers compare with every heat of your class that round; a main with its own field
                classRaces: isMain ? [r] : races.filter((x) => x.className === r.className && x.status === "complete" && x.resultId),
              });
            }
      const ids = [...new Set(mine.flatMap((m) => m.classRaces.map((r) => r.resultId!)))];
      const stats = new Map<string, RacerStat[]>();
      await pool(ids, 6, async (id) => {
        stats.set(id, await fetchRaceStats(slug, id).catch(() => []));
      });
      for (const m of mine.sort((a, b) => (a.at && b.at && a.at !== b.at ? (a.at < b.at ? -1 : 1) : a.order - b.order))) {
        const all = m.classRaces.flatMap((r) => stats.get(r.resultId!) ?? []);
        const meRow = (stats.get(m.race.resultId!) ?? []).find((x) => x.driver.toUpperCase() === m.driver.toUpperCase());
        runs.push({
          key: `r:${m.race.resultId}:${m.tx}`,
          tx: m.tx,
          date: m.at?.slice(0, 10) ?? baseTo,
          at: m.at ? `${m.at}:00` : null,
          kind: "race",
          label: roundLabel(m.round, m.race.heat),
          className: m.race.className,
          me: meRow ? fromRacer(meRow) : NAN,
          field: all.filter((x) => x.driver.toUpperCase() !== m.driver.toUpperCase()).map((x) => ({ driver: x.driver, s: fromRacer(x) })),
        });
      }
    } catch (e) {
      warnings.push(`Couldn't read the race from LiveRC (${e instanceof Error ? e.message : "error"}).`);
    }
  }

  // In time order; on a day, practice before race rounds when times are missing
  runs.sort((a, b) => {
    if (a.date !== b.date) return a.date < b.date ? -1 : 1;
    if (a.at && b.at && a.at !== b.at) return a.at < b.at ? -1 : 1;
    return a.kind !== b.kind ? (a.kind === "practice" ? -1 : 1) : 0;
  });

  // Suggest joining the practice days right before the event (up to a week) that you ran in
  let suggest: Insights["suggest"] = null;
  if (eventDate && !range.joined) {
    const before = await db
      .selectDistinct({ date: practiceSessions.date })
      .from(practiceSessions)
      .where(
        and(
          eq(practiceSessions.trackSlug, slug),
          eq(practiceSessions.kind, "practice"),
          inArray(practiceSessions.transponder, txs),
          between(
            practiceSessions.date,
            addDays(baseFrom, -7),
            addDays(baseFrom, -1),
          ),
        ),
      )
      .orderBy(asc(practiceSessions.date));
    if (before.length) {
      const first = before[0].date;
      const last = before[before.length - 1].date;
      suggest = {
        days: [...new Set([...before.map((b) => b.date), ...shown])].sort(),
        label: `+ Practice ${fmtDay(first)}${first !== last ? `–${fmtDay(last).replace(/^\w+ /, "")}` : ""}`,
      };
    }
  }
  return { range, suggest, calendar, needsSync, runs, warnings };
}

/** Days for the picker: your practice runs per day (last year), track practice days, and the event's race days. */
async function calendarOf(slug: string, txs: string[], race: string[]) {
  const since = addDays(today(), -400);
  const mine = txs.length
    ? await db
        .select({ date: practiceSessions.date, n: sql<number>`count(*)::int` })
        .from(practiceSessions)
        .where(
          and(
            eq(practiceSessions.trackSlug, slug),
            eq(practiceSessions.kind, "practice"),
            inArray(practiceSessions.transponder, txs),
            gte(practiceSessions.date, since),
          ),
        )
        .groupBy(practiceSessions.date)
    : [];
  const track = await db
    .select({ date: practiceDays.date, n: practiceDays.sessions })
    .from(practiceDays)
    .where(and(eq(practiceDays.trackSlug, slug), gte(practiceDays.date, since), sql`${practiceDays.sessions} > 0`));
  return {
    mine: Object.fromEntries(mine.map((m) => [m.date, Number(m.n)])),
    track: Object.fromEntries(track.map((t) => [t.date, t.n])),
    race,
  };
}

/** The event's own days (its listed date through its last race) and the days races ran. */
export async function eventDays(slug: string, eventId: string, eventDate: string | null) {
  const page = await fetchEventPage(slug, eventId);
  const raceDays = [...new Set(page.completed.map((c) => c.at?.slice(0, 10)).filter((d): d is string => !!d))].sort();
  const from = eventDate ?? raceDays[0] ?? null;
  if (!from) return { days: [] as string[], raceDays };
  const last = raceDays[raceDays.length - 1];
  const to = last && last > from ? last : from;
  const days: string[] = [];
  for (let d = from; d <= to && days.length < 30; d = addDays(d, 1)) days.push(d);
  return { days, raceDays };
}
