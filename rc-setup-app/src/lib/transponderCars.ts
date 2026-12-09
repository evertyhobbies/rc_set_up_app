import "server-only";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { garageCars, transponderCars, transponders } from "@/db/schema";
import { rows } from "./rows";

/**
 * Which garage car each transponder was in over time. A chip moves between cars, so a run belongs to the car
 * the chip was in on the run's date: the latest entry on or before that date (or the first entry, for older
 * runs). transponders.garage_car_id mirrors the newest entry, as the "current" car; the car_model_id columns
 * follow along with that car's chassis.
 */

export const EARLIEST = "2000-01-01";
export type CarEntry = { id: string; fromDate: string; carId: string | null };
/** Transponder number → its entries, oldest first. */
export type CarHistory = Map<string, CarEntry[]>;

const isDate = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d);

export async function carHistory(userId: string): Promise<CarHistory> {
  const rows = await db
    .select({ id: transponderCars.id, number: transponders.number, fromDate: transponderCars.fromDate, carId: transponderCars.garageCarId })
    .from(transponderCars)
    .innerJoin(transponders, eq(transponders.id, transponderCars.transponderId))
    .where(eq(transponderCars.userId, userId))
    .orderBy(asc(transponderCars.fromDate));
  const out: CarHistory = new Map();
  for (const r of rows) {
    const list = out.get(r.number) ?? [];
    list.push({ id: r.id, fromDate: r.fromDate, carId: r.carId });
    out.set(r.number, list);
  }
  return out;
}

/** The car a transponder was in on a date. `fallback` (its current car) when it has no history. */
export function carOn(h: CarHistory, number: string, date: string | null | undefined, fallback: string | null = null): string | null {
  const list = h.get(number);
  if (!list?.length) return fallback;
  if (!date) return list[list.length - 1].carId;
  let car = list[0].carId;
  for (const e of list) if (e.fromDate <= date) car = e.carId;
  return car;
}

/** Every transponder's garage car on a date, by number. */
export async function carsOnDate(userId: string, date: string | null | undefined) {
  const [h, txs] = await Promise.all([
    carHistory(userId),
    db.select({ number: transponders.number, carId: transponders.garageCarId }).from(transponders).where(eq(transponders.userId, userId)),
  ]);
  return Object.fromEntries(txs.map((t) => [t.number, carOn(h, t.number, date, t.carId)])) as Record<string, string | null>;
}

/** Keep transponders.car_model_id on the newest entry. */
async function syncCurrent(transponderId: string) {
  await rows(sql`
    UPDATE transponders t SET garage_car_id = c.garage_car_id, car_model_id = c.car_model_id
      FROM (SELECT garage_car_id, car_model_id FROM transponder_cars WHERE transponder_id = ${transponderId}
             ORDER BY from_date DESC LIMIT 1) c
     WHERE t.id = ${transponderId}`);
}

/**
 * The chip is in this car from `fromDate` on (until its next entry). The first car a chip gets covers its
 * whole past. Returns false for a bad date.
 */
export async function setCarFrom(userId: string, transponderId: string, carId: string | null, fromDate: string) {
  if (!isDate(fromDate)) return false;
  const [car] = carId
    ? await db.select({ chassis: garageCars.chassisModelId }).from(garageCars).where(and(eq(garageCars.id, carId), eq(garageCars.userId, userId)))
    : [];
  const garageCarId = car ? carId : null;
  const carModelId = car?.chassis ?? null;
  const [any] = await db.select({ id: transponderCars.id }).from(transponderCars).where(eq(transponderCars.transponderId, transponderId)).limit(1);
  const from = any ? fromDate : EARLIEST;
  await db
    .insert(transponderCars)
    .values({ userId, transponderId, garageCarId, carModelId, fromDate: from })
    .onConflictDoUpdate({ target: [transponderCars.transponderId, transponderCars.fromDate], set: { garageCarId, carModelId, createdAt: new Date() } });
  // Drop an entry that now repeats the one before it
  await tidy(transponderId);
  await syncCurrent(transponderId);
  return true;
}

/** Move an entry's start date. The oldest entry always covers the past. */
export async function moveEntry(userId: string, entryId: string, fromDate: string) {
  if (!isDate(fromDate)) return { error: "Pick a date" };
  const [e] = await db.select().from(transponderCars).where(and(eq(transponderCars.id, entryId), eq(transponderCars.userId, userId)));
  if (!e) return { error: "Unknown entry" };
  const [clash] = await db
    .select({ id: transponderCars.id })
    .from(transponderCars)
    .where(and(eq(transponderCars.transponderId, e.transponderId), eq(transponderCars.fromDate, fromDate)));
  if (clash && clash.id !== e.id) return { error: "There's already a change on that day" };
  await db.update(transponderCars).set({ fromDate }).where(eq(transponderCars.id, e.id));
  await tidy(e.transponderId);
  await syncCurrent(e.transponderId);
  return { ok: true };
}

export async function deleteEntry(userId: string, entryId: string) {
  const [e] = await db.select().from(transponderCars).where(and(eq(transponderCars.id, entryId), eq(transponderCars.userId, userId)));
  if (!e) return { error: "Unknown entry" };
  const n = await db.select({ id: transponderCars.id }).from(transponderCars).where(eq(transponderCars.transponderId, e.transponderId));
  if (n.length <= 1) return { error: "A transponder keeps at least one car; change it instead" };
  await db.delete(transponderCars).where(eq(transponderCars.id, e.id));
  await tidy(e.transponderId);
  await syncCurrent(e.transponderId);
  return { ok: true };
}

/** Remove entries that repeat the car of the entry before them. */
async function tidy(transponderId: string) {
  const list = await db
    .select({ id: transponderCars.id, carId: transponderCars.garageCarId })
    .from(transponderCars)
    .where(eq(transponderCars.transponderId, transponderId))
    .orderBy(asc(transponderCars.fromDate));
  const drop = list.filter((e, i) => i > 0 && e.carId === list[i - 1].carId).map((e) => e.id);
  if (drop.length) await db.delete(transponderCars).where(inArray(transponderCars.id, drop));
}
