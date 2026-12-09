import "server-only";
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { logbookEvents, logbookRuns, practiceFeedback, practicePreps, practiceSessions } from "@/db/schema";
import { normalizeFeedback, type Feedback } from "./feedback";
import { lapSeconds } from "./lapTime";
import { fetchPracticeDetail, fetchPracticeSessions, type PracticeDetail } from "./liverc";
import { effectiveSetups, pinsFor, raceSetups, setupRefs } from "./practicePins";
import { normalizePrep, type Prep } from "./prep";
import { raceRun, sheetRanks } from "./raceRuns";
import { buildSchedule } from "./raceSchedule";
import { getRacerSettings, listTransponders } from "./racer";
import { listGarageCars } from "./garage";
import { carsOnDate } from "./transponderCars";

export type LogResult = {
  // race
  state?: "done" | "upcoming" | "skipped";
  pos?: number;
  of?: number;
  lapsTime?: string | null;
  consistency?: string | null;
  resultId?: string | null;
  carNo?: string;
  // practice
  laps?: number;
  length?: string | null;
  avg?: string | null;
  top5?: string | null;
  // both
  fastLap?: string | null;
  fastLapNo?: number | null;
  lapList?: { n: number; time: string }[];
};

type RunRow = typeof logbookRuns.$inferInsert;

/** The car each transponder was in on the day: frozen into the logbook when you save. */
async function carsNow(userId: string, date: string | null | undefined) {
  const [txs, cars, carOf] = await Promise.all([listTransponders(), listGarageCars(userId), carsOnDate(userId, date)]);
  const byId = new Map(cars.map((c) => [c.id, c]));
  return {
    txs,
    carOf,
    car: (tx: string) => {
      const t = txs.find((x) => x.number === tx);
      const c = byId.get(carOf[tx] ?? "") ?? null;
      return { garageCarId: c?.id ?? null, carModelId: c?.chassisId ?? null, carLabel: c ? c.name : null, alias: t?.classLabel ?? null };
    },
  };
}

async function notesFor(userId: string, ids: string[]) {
  if (!ids.length) return { prep: new Map<string, Prep>(), fb: new Map<string, Feedback>() };
  const [p, f] = await Promise.all([
    db.select().from(practicePreps).where(and(eq(practicePreps.userId, userId), inArray(practicePreps.sessionId, ids))),
    db.select().from(practiceFeedback).where(and(eq(practiceFeedback.userId, userId), inArray(practiceFeedback.sessionId, ids))),
  ]);
  return {
    prep: new Map(p.map((x) => [x.sessionId, normalizePrep(x.data)])),
    fb: new Map(f.map((x) => [x.sessionId, normalizeFeedback(x.data)])),
  };
}

function summarize(rows: RunRow[]) {
  // Per car (transponder), so one car's results never mix with another's
  const byTx = new Map<string, RunRow[]>();
  for (const r of rows) byTx.set(r.transponder ?? "", [...(byTx.get(r.transponder ?? "") ?? []), r]);
  const byCar = [...byTx.values()].map((rs) => ({ car: rs[0].carLabel ?? rs[0].className ?? "Car", ...overall(rs) }));
  return { ...overall(rows), cars: [...new Set(rows.map((r) => r.carLabel).filter(Boolean))], byCar };
}

function overall(rows: RunRow[]) {
  const res = rows.map((r) => r.result as LogResult);
  const laps = res.map((r) => lapSeconds(r.fastLap)).filter(Number.isFinite);
  const finishes = rows.filter((r) => (r.result as LogResult).pos);
  const best = finishes.sort((a, b) => (a.result as LogResult).pos! - (b.result as LogResult).pos!)[0];
  const ratings = rows.map((r) => (r.feedback as Feedback | null)?.rating).filter((x): x is number => typeof x === "number");
  return {
    runs: rows.length,
    classes: [...new Set(rows.map((r) => r.className).filter(Boolean))],
    bestLap: laps.length ? Math.min(...laps).toFixed(3) : null,
    bestFinish: best ? { pos: (best.result as LogResult).pos, of: (best.result as LogResult).of, label: best.label } : null,
    avgRating: ratings.length ? Math.round((ratings.reduce((a, b) => a + b, 0) / ratings.length) * 10) / 10 : null,
    versions: [...new Set(rows.map((r) => r.setupLabel).filter(Boolean))],
  };
}

/** Insert or replace a logbook entry (one per race event, or per practice day at a track). */
async function upsert(
  userId: string,
  key: { kind: "race" | "practice"; trackSlug: string; eventId: string | null; date: string },
  meta: { name: string; trackName: string | null },
  rows: Omit<RunRow, "logbookEventId">[],
) {
  const where = and(
    eq(logbookEvents.userId, userId),
    eq(logbookEvents.kind, key.kind),
    eq(logbookEvents.trackSlug, key.trackSlug),
    key.kind === "race" ? eq(logbookEvents.eventId, key.eventId!) : eq(logbookEvents.date, key.date),
  );
  const [existing] = await db.select({ id: logbookEvents.id }).from(logbookEvents).where(where);
  const summary = summarize(rows as RunRow[]);
  let id: string;
  if (existing) {
    id = existing.id;
    // Keep a name you've edited; refresh everything else
    await db.update(logbookEvents).set({ date: key.date, trackName: meta.trackName, summary, savedAt: new Date() }).where(eq(logbookEvents.id, id));
    await db.delete(logbookRuns).where(eq(logbookRuns.logbookEventId, id));
  } else {
    const [e] = await db
      .insert(logbookEvents)
      .values({ userId, ...key, name: meta.name, trackName: meta.trackName, summary })
      .returning({ id: logbookEvents.id });
    id = e.id;
  }
  if (rows.length) await db.insert(logbookRuns).values(rows.map((r) => ({ ...r, logbookEventId: id })));
  return { id, runs: rows.length, updated: !!existing };
}

/** Save the race event the dashboard is following: every race of yours with its result, car, setup, prep and feedback. */
export async function saveRaceEvent(userId: string) {
  const s = await getRacerSettings();
  if (!s.trackSlug || !s.eventId) throw new Error("Pick a track and event first");
  const { txs, car, carOf } = await carsNow(userId, s.eventDate);
  const sched = await buildSchedule(s.trackSlug, s.eventId, txs.map((t) => t.number));
  const ranks = sheetRanks(sched.heatSheets);
  const runs = sched.mine.map((m) => ({ m, ...raceRun(s.eventId!, ranks, m) }));
  const eff = await raceSetups(userId, s.trackSlug, runs.map((r) => ({ id: r.id, tx: r.m.tx, seq: r.seq })), s.eventDate, carOf);
  const refs = new Map(
    (await setupRefs(userId, [...new Set([...eff.values()].map((e) => e.setupId).filter((x): x is string => !!x))])).map((r) => [r.id, r]),
  );
  const { prep, fb } = await notesFor(userId, runs.map((r) => r.id));
  const rows = runs.map(({ m, id, seq, label }) => {
    const e = eff.get(id);
    const ref = e?.setupId ? refs.get(e.setupId) : undefined;
    const c = car(m.tx);
    const result: LogResult = {
      state: m.state,
      carNo: m.carNo,
      resultId: m.resultId,
      ...(m.result
        ? { pos: m.result.pos, of: m.result.of, lapsTime: m.result.lapsTime, fastLap: m.result.fastLap, fastLapNo: m.result.fastLapNo, consistency: m.result.consistency }
        : {}),
    };
    return {
      sessionId: id,
      transponder: m.tx,
      garageCarId: c.garageCarId,
      carModelId: c.carModelId,
      carLabel: c.carLabel,
      className: m.className,
      label: m.heat ? `${label} · ${m.heat}` : label,
      at: null,
      seq,
      result,
      setupId: ref?.id ?? null,
      setupLabel: ref ? `v${ref.versionNo} · ${ref.name}` : null,
      setupPinned: !!e?.pinned,
      prep: prep.get(id) ?? null,
      feedback: fb.get(id) ?? null,
    };
  });
  return upsert(
    userId,
    { kind: "race", trackSlug: s.trackSlug, eventId: s.eventId, date: s.eventDate ?? new Date().toISOString().slice(0, 10) },
    { name: s.eventName ?? `Event ${s.eventId}`, trackName: s.trackName },
    rows,
  );
}

/** Save one practice day at the selected track: your runs with laps, car, setup, prep and feedback. */
export async function savePracticeDay(userId: string, date: string) {
  const s = await getRacerSettings();
  if (!s.trackSlug) throw new Error("Pick a track first");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error("Pick a practice day");
  const { txs, car, carOf } = await carsNow(userId, date);
  const mineTx = new Set(txs.map((t) => t.number));
  // Fresh copy (short cache) so the day's last runs are included
  const sessions = (await fetchPracticeSessions(s.trackSlug, date, true))
    .filter((x) => mineTx.has(x.transponder))
    .sort((a, b) => ((a.at ?? "") < (b.at ?? "") ? -1 : 1));
  const ids = sessions.map((x) => x.id);

  // Lap-by-lap detail: stored by practice sync when available, else fetched now
  const stored = ids.length
    ? await db.select({ id: practiceSessions.id, detail: practiceSessions.detail }).from(practiceSessions).where(inArray(practiceSessions.id, ids))
    : [];
  const detail = new Map(stored.filter((x) => x.detail).map((x) => [x.id, x.detail as PracticeDetail]));
  const missing = ids.filter((id) => !detail.has(id));
  for (let i = 0; i < missing.length; i += 4)
    await Promise.all(
      missing.slice(i, i + 4).map(async (id) => {
        const d = await fetchPracticeDetail(s.trackSlug!, id).catch(() => null);
        if (d) detail.set(id, d);
      }),
    );

  const pins = await pinsFor(userId, s.trackSlug, [...new Set(sessions.map((x) => x.transponder))]);
  const eff = effectiveSetups(sessions.map((x) => ({ ...x, date, car: carOf[x.transponder] ?? null })), pins);
  const refs = new Map(
    (await setupRefs(userId, [...new Set([...eff.values()].map((e) => e.setupId).filter((x): x is string => !!x))])).map((r) => [r.id, r]),
  );
  const { prep, fb } = await notesFor(userId, ids);
  const rows = sessions.map((x, i) => {
    const d = detail.get(x.id);
    const e = eff.get(x.id);
    const ref = e?.setupId ? refs.get(e.setupId) : undefined;
    const c = car(x.transponder);
    const result: LogResult = {
      laps: x.laps,
      length: x.length,
      fastLap: x.fast ?? d?.fastest ?? null,
      fastLapNo: d?.lapList.find((l) => l.fast)?.n ?? null,
      avg: x.avg ?? d?.avg ?? null,
      top5: d?.top5 ?? null,
      consistency: d?.consistency ?? null,
      lapList: d?.lapList.filter((l) => !l.invalid).map((l) => ({ n: l.n, time: l.time })),
    };
    return {
      sessionId: x.id,
      transponder: x.transponder,
      garageCarId: c.garageCarId,
      carModelId: c.carModelId,
      carLabel: c.carLabel,
      className: x.className && !/unknown class/i.test(x.className) ? x.className : c.alias ?? x.className,
      label: x.timeLabel.replace(/:\d{2}([ap]m)$/, "$1"),
      at: x.at,
      seq: i,
      result,
      setupId: ref?.id ?? null,
      setupLabel: ref ? `v${ref.versionNo} · ${ref.name}` : null,
      setupPinned: !!e?.pinned,
      prep: prep.get(x.id) ?? null,
      feedback: fb.get(x.id) ?? null,
    };
  });
  return upsert(
    userId,
    { kind: "practice", trackSlug: s.trackSlug, eventId: null, date },
    { name: `Practice · ${s.trackName ?? s.trackSlug}`, trackName: s.trackName },
    rows,
  );
}

export async function listLogbook(userId: string) {
  const events = await db
    .select()
    .from(logbookEvents)
    .where(eq(logbookEvents.userId, userId))
    .orderBy(desc(logbookEvents.date), desc(logbookEvents.savedAt));
  if (!events.length) return events;
  // Summaries from the saved runs (per car), so older entries get the same breakdown
  const runs = await db
    .select()
    .from(logbookRuns)
    .where(inArray(logbookRuns.logbookEventId, events.map((e) => e.id)))
    .orderBy(asc(logbookRuns.seq));
  return events.map((e) => {
    const rs = runs.filter((r) => r.logbookEventId === e.id);
    return rs.length ? { ...e, summary: summarize(rs) } : e;
  });
}

export async function getLogbookEntry(userId: string, id: string) {
  const [e] = await db.select().from(logbookEvents).where(and(eq(logbookEvents.id, id), eq(logbookEvents.userId, userId)));
  if (!e) return null;
  const runs = await db.select().from(logbookRuns).where(eq(logbookRuns.logbookEventId, id)).orderBy(asc(logbookRuns.transponder), asc(logbookRuns.seq));
  return { ...e, runs };
}

/** The saved logbook entry for the current race event or a practice day, if any. */
export async function findSaved(userId: string, q: { kind: "race" | "practice"; trackSlug: string; eventId?: string | null; date?: string | null }) {
  const [e] = await db
    .select({ id: logbookEvents.id, savedAt: logbookEvents.savedAt })
    .from(logbookEvents)
    .where(
      and(
        eq(logbookEvents.userId, userId),
        eq(logbookEvents.kind, q.kind),
        eq(logbookEvents.trackSlug, q.trackSlug),
        q.kind === "race" ? eq(logbookEvents.eventId, q.eventId ?? "") : eq(logbookEvents.date, q.date ?? ""),
      ),
    );
  return e ?? null;
}
