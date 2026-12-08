import "server-only";
import { and, eq, inArray, isNotNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { practicePins, practiceSessions, setups } from "@/db/schema";

/**
 * Setup versions attached to practice sessions. A session without its own pin runs on the
 * setup of the latest pinned session before it on the same transponder (carried over, across days).
 */

import type { SessionSetup, SetupChange, SetupRef } from "./practicePinTypes";
export type { SessionSetup, SetupChange, SetupRef };
type Pin = { sessionId: string; setupId: string; transponder: string; when: string; car: string | null };

const whenOf = (s: { at: string | null; date: string }) => s.at ?? `${s.date}T00:00:00`;

/** Every pin of this racer on these transponders at a track, oldest first. */
export async function pinsFor(userId: string, trackSlug: string, txs: string[], kind: "practice" | "race" = "practice"): Promise<Pin[]> {
  if (!txs.length) return [];
  const rows = await db
    .select({
      sessionId: practicePins.sessionId,
      setupId: practicePins.setupId,
      transponder: practiceSessions.transponder,
      at: practiceSessions.at,
      date: practiceSessions.date,
      car: setups.carModelId,
    })
    .from(practicePins)
    .innerJoin(practiceSessions, eq(practiceSessions.id, practicePins.sessionId))
    .innerJoin(setups, eq(setups.id, practicePins.setupId))
    .where(and(eq(practicePins.userId, userId), eq(practiceSessions.trackSlug, trackSlug), eq(practiceSessions.kind, kind), inArray(practiceSessions.transponder, txs)));
  return rows.map((r) => ({ sessionId: r.sessionId, setupId: r.setupId, transponder: r.transponder, when: whenOf(r), car: r.car })).sort((a, b) => (a.when < b.when ? -1 : 1));
}

/**
 * The setup each session ran on: its own pin, or carried over from the latest pin before it on the same
 * transponder in the same car (`car` = the car the chip was in that day; a chip moved to another car
 * doesn't carry the old car's setup).
 */
export function effectiveSetups(sessions: { id: string; transponder: string; at: string | null; date: string; car?: string | null }[], pins: Pin[]) {
  const own = new Map(pins.map((p) => [p.sessionId, p.setupId]));
  const out = new Map<string, SessionSetup>();
  for (const s of sessions) {
    const when = whenOf(s);
    const before = pins.filter((p) => p.transponder === s.transponder && p.sessionId !== s.id && p.when <= when && (s.car === undefined || p.car === s.car));
    const prev = before.length ? before[before.length - 1].setupId : null;
    const mine = own.get(s.id);
    out.set(s.id, mine ? { setupId: mine, pinned: true, changed: mine !== prev } : { setupId: prev, pinned: false, changed: false });
  }
  return out;
}

/** Saved versions (not masters) of this racer, by id. */
export async function setupRefs(userId: string, ids: string[]): Promise<SetupRef[]> {
  if (!ids.length) return [];
  const rows = await db
    .select({ id: setups.id, versionNo: setups.versionNo, name: setups.name, carModelId: setups.carModelId })
    .from(setups)
    .where(and(eq(setups.userId, userId), inArray(setups.id, ids), isNotNull(setups.versionNo)));
  return rows.map((r) => ({ ...r, versionNo: r.versionNo ?? 0 }));
}

/** This racer's saved versions for each model. */
export async function versionsByModel(userId: string, modelIds: string[]) {
  const out: Record<string, SetupRef[]> = {};
  if (!modelIds.length) return out;
  const rows = await db
    .select({ id: setups.id, versionNo: setups.versionNo, name: setups.name, carModelId: setups.carModelId })
    .from(setups)
    .where(and(eq(setups.userId, userId), inArray(setups.carModelId, modelIds), isNotNull(setups.versionNo)));
  for (const r of rows.sort((a, b) => (b.versionNo ?? 0) - (a.versionNo ?? 0)))
    (out[r.carModelId!] ??= []).push({ ...r, versionNo: r.versionNo ?? 0 });
  return out;
}


// Event boxes on a sheet (not setup): left out of "what changed"
const EVENT_INFO = /^(race|event|race ?\/ ?event|track|date|driver|name|notes?|qualif\w*|final|position|best lap)$/i;

/** What changed between consecutive setups: "fromId>toId" → changes. Values are matched by field (and wheel). */
export async function setupChanges(pairs: [string, string][]) {
  const out: Record<string, SetupChange[]> = {};
  const ids = [...new Set(pairs.flat())];
  if (!ids.length) return out;
  const rows = (
    await db.execute(sql`
      SELECT v.setup_id, v.field_id, v.corner, v.value, f.label, f.unit, f.sort_order, s.sort_order AS section_order
        FROM setup_values v
        JOIN template_fields f ON f.id = v.field_id
        JOIN template_sections s ON s.id = f.section_id
       WHERE v.setup_id IN (${sql.join(ids.map((i) => sql`${i}::uuid`), sql`, `)}) AND v.value IS NOT NULL AND v.value <> ''`)
  ).rows as { setup_id: string; field_id: string; corner: string | null; value: string; label: string; unit: string | null; sort_order: number; section_order: number }[];
  const bySetup = new Map<string, Map<string, (typeof rows)[number]>>();
  for (const r of rows) {
    const m = bySetup.get(r.setup_id) ?? new Map();
    m.set(`${r.field_id}|${r.corner ?? ""}`, r);
    bySetup.set(r.setup_id, m);
  }
  for (const [a, b] of pairs) {
    const A = bySetup.get(a) ?? new Map(), B = bySetup.get(b) ?? new Map();
    const keys = [...new Set([...A.keys(), ...B.keys()])];
    const list = keys
      .map((k) => ({ k, x: A.get(k), y: B.get(k) }))
      .filter(({ x, y }) => (x?.value ?? "") !== (y?.value ?? "") && !EVENT_INFO.test((x ?? y)!.label.trim()))
      .sort((p, q) => {
        const r = (p.x ?? p.y)!, s = (q.x ?? q.y)!;
        return r.section_order - s.section_order || r.sort_order - s.sort_order || (r.corner ?? "").localeCompare(s.corner ?? "");
      })
      .map(({ x, y }) => {
        const r = (x ?? y)!;
        const unit = r.unit ? ` ${r.unit}` : "";
        return { label: `${r.label}${r.corner ? ` ${r.corner}` : ""}`, from: x ? `${x.value}${unit}` : "–", to: y ? `${y.value}${unit}` : "–" };
      });
    out[`${a}>${b}`] = list;
  }
  return out;
}

/** A run (practice session or race) as the dashboards send it with a setup/prep/feedback save. */
export type RunInput = {
  id: string;
  transponder: string;
  at: string | null;
  driver: string;
  className: string;
  laps: number;
  length: string | null;
  fast: string | null;
  avg: string | null;
  kind: "practice" | "race";
  eventId: string | null;
  seq: number | null;
  label: string | null;
};

const s80 = (v: unknown, n = 80) => (typeof v === "string" ? v.slice(0, n) : null);

/**
 * Read a run from a request body. Practice ids are LiveRC's numeric session ids; race runs are
 * "r<event>-<heat sheet>-<race>-<transponder>" and carry their event and running order.
 */
export function readRun(v: unknown): RunInput | null {
  const s = (v ?? {}) as Record<string, unknown>;
  const id = s80(s.id) ?? "";
  const race = /^r[0-9A-Za-z-]{3,79}$/.test(id);
  if (!race && !/^\d{1,20}$/.test(id)) return null;
  const seq = Number(s.seq);
  return {
    id,
    transponder: String(s.transponder ?? "").replace(/\D/g, "").slice(0, 20),
    at: race ? null : s80(s.at, 19),
    driver: s80(s.driver) ?? "",
    className: s80(s.className) ?? "",
    laps: Math.max(0, Math.round(Number(s.laps) || 0)),
    length: s80(s.length, 12),
    fast: s80(s.fast, 12),
    avg: s80(s.avg, 12),
    kind: race ? "race" : "practice",
    eventId: race ? (s80(s.eventId, 20) ?? "").replace(/\D/g, "") || null : null,
    seq: race && Number.isInteger(seq) && seq >= 0 && seq < 1000000 ? seq : null,
    label: race ? s80(s.label, 60) : null,
  };
}

/** Store a run's row so pins, prep and feedback can point at it (never overwrites what practice sync stored). */
export async function ensureSessionRow(trackSlug: string, date: string, s: RunInput) {
  const row = {
    trackSlug,
    transponder: s.transponder,
    date,
    at: s.at,
    driver: s.driver,
    className: s.className,
    laps: s.laps,
    length: s.length,
    fast: s.fast,
    avg: s.avg,
    kind: s.kind,
    eventId: s.eventId,
    seq: s.seq,
    label: s.label,
  };
  const q = db.insert(practiceSessions).values({ id: s.id, ...row });
  if (s.kind === "race")
    // Race results fill in after the race: keep them current
    await q.onConflictDoUpdate({
      target: practiceSessions.id,
      set: { seq: s.seq, label: s.label, className: s.className, laps: s.laps, length: s.length, fast: s.fast, avg: s.avg },
    });
  else await q.onConflictDoNothing();
}

/**
 * Setup each race ran on: its own pin, else the last pinned earlier race in the event (running
 * order), else the setup of your latest practice run up to the event's day (so race day starts on what you practiced).
 */
export async function raceSetups(
  userId: string,
  trackSlug: string,
  races: { id: string; tx: string; seq: number }[],
  eventDate?: string | null, // only practice up to the event's day carries in
  carOf?: Record<string, string | null>, // transponder → the car it's in for this event
) {
  const out = new Map<string, SessionSetup>();
  if (!races.length) return out;
  const txs = [...new Set(races.map((r) => r.tx))];
  const [own, practice] = await Promise.all([
    db
      .select({ sessionId: practicePins.sessionId, setupId: practicePins.setupId })
      .from(practicePins)
      .where(and(eq(practicePins.userId, userId), inArray(practicePins.sessionId, races.map((r) => r.id)))),
    pinsFor(userId, trackSlug, txs),
  ]);
  const pin = new Map(own.map((p) => [p.sessionId, p.setupId]));
  for (const tx of txs) {
    const cutoff = eventDate ? `${eventDate}T23:59:59` : null;
    const car = carOf ? carOf[tx] ?? null : undefined;
    const fromPractice =
      practice.filter((p) => p.transponder === tx && (!cutoff || p.when <= cutoff) && (car === undefined || p.car === car)).at(-1)?.setupId ?? null;
    let prev = fromPractice;
    for (const r of races.filter((x) => x.tx === tx).sort((a, b) => a.seq - b.seq)) {
      const mine = pin.get(r.id);
      if (mine) {
        out.set(r.id, { setupId: mine, pinned: true, changed: mine !== prev });
        prev = mine;
      } else out.set(r.id, { setupId: prev, pinned: false, changed: false });
    }
  }
  return out;
}
