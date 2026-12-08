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
type Pin = { sessionId: string; setupId: string; transponder: string; when: string };

const whenOf = (s: { at: string | null; date: string }) => s.at ?? `${s.date}T00:00:00`;

/** Every pin of this racer on these transponders at a track, oldest first. */
export async function pinsFor(userId: string, trackSlug: string, txs: string[]): Promise<Pin[]> {
  if (!txs.length) return [];
  const rows = await db
    .select({
      sessionId: practicePins.sessionId,
      setupId: practicePins.setupId,
      transponder: practiceSessions.transponder,
      at: practiceSessions.at,
      date: practiceSessions.date,
    })
    .from(practicePins)
    .innerJoin(practiceSessions, eq(practiceSessions.id, practicePins.sessionId))
    .where(and(eq(practicePins.userId, userId), eq(practiceSessions.trackSlug, trackSlug), inArray(practiceSessions.transponder, txs)));
  return rows.map((r) => ({ sessionId: r.sessionId, setupId: r.setupId, transponder: r.transponder, when: whenOf(r) })).sort((a, b) => (a.when < b.when ? -1 : 1));
}

/** The setup each session ran on: its own pin, or carried over from the latest pin before it. */
export function effectiveSetups(sessions: { id: string; transponder: string; at: string | null; date: string }[], pins: Pin[]) {
  const own = new Map(pins.map((p) => [p.sessionId, p.setupId]));
  const out = new Map<string, SessionSetup>();
  for (const s of sessions) {
    const when = whenOf(s);
    const before = pins.filter((p) => p.transponder === s.transponder && p.sessionId !== s.id && p.when <= when);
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

/** Store a session row so a pin can point at it (never overwrites what sync stored). */
export async function ensureSessionRow(trackSlug: string, date: string, s: {
  id: string; transponder: string; at: string | null; driver: string; className: string; laps: number; length: string | null; fast: string | null; avg: string | null;
}) {
  await db
    .insert(practiceSessions)
    .values({ id: s.id, trackSlug, transponder: s.transponder, date, at: s.at, driver: s.driver, className: s.className, laps: s.laps, length: s.length, fast: s.fast, avg: s.avg })
    .onConflictDoNothing();
}
