"use server";

import { and, eq, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { garageCars, racerSettings, transponderBrands, transponders } from "@/db/schema";
import { isSlug } from "@/lib/liverc";
import { isUuid } from "@/lib/rows";
import { currentUser, currentUserId, visibleTo } from "@/lib/currentUser";
import { deleteEntry, moveEntry, setCarFrom } from "@/lib/transponderCars";

function refresh() {
  revalidatePath("/racer");
  revalidatePath("/racer/settings");
  revalidatePath("/admin/transponders");
  revalidatePath("/admin");
  revalidatePath("/garage");
}

const today = () => new Date().toISOString().slice(0, 10);
const okDate = (d: unknown): d is string => typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d);

async function upsert(values: Partial<typeof racerSettings.$inferInsert>) {
  const userId = await currentUserId();
  await db
    .insert(racerSettings)
    .values({ ...values, userId, updatedAt: new Date() })
    .onConflictDoUpdate({ target: racerSettings.userId, set: { ...values, updatedAt: new Date() } });
}

/** A brand id the racer may use (system or their own), else null. */
async function usableBrand(brandId: string | null | undefined) {
  if (!brandId || !isUuid(brandId)) return null;
  const userId = await currentUserId();
  const [b] = await db
    .select({ id: transponderBrands.id })
    .from(transponderBrands)
    .where(and(eq(transponderBrands.id, brandId), visibleTo(transponderBrands, userId)));
  return b?.id ?? null;
}

/** Follow a LiveRC track (clears the event when the track changes). */
export async function saveTrack(slug: string, name: string) {
  if (!isSlug(slug)) return { error: "Pick a track from the list" };
  await upsert({ trackSlug: slug.toLowerCase(), trackName: name.slice(0, 120), eventId: null, eventName: null, eventDate: null, joinFrom: null, joinTo: null, joinDays: null });
  refresh();
  return { ok: true };
}

export async function saveEvent(id: string | null, name: string | null, date: string | null) {
  if (id !== null && !/^\d+$/.test(id)) return { error: "Pick an event from the list" };
  await upsert({
    eventId: id,
    eventName: name ? name.slice(0, 160) : null,
    eventDate: date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : null,
    joinFrom: null,
    joinTo: null,
    joinDays: null,
  });
  refresh();
  return { ok: true };
}

function cleanNumber(n: string) {
  return n.replace(/\D/g, "");
}

/** A car model id the racer may link (system or their own), else null. */
/** One of the racer's garage cars, or null. */
async function usableCar(carId: string | null | undefined) {
  if (!carId || !isUuid(carId)) return null;
  const userId = await currentUserId();
  const [c] = await db
    .select({ id: garageCars.id })
    .from(garageCars)
    .where(and(eq(garageCars.id, carId), eq(garageCars.userId, userId)));
  return c?.id ?? null;
}

export async function addTransponder(number: string, classLabel: string, carId: string | null, brandId: string | null = null) {
  const userId = await currentUserId();
  const num = cleanNumber(number);
  if (num.length < 5 || num.length > 10) return { error: "Transponder numbers are usually 7 digits" };
  const mine = eq(transponders.userId, userId);
  const existing = await db.select({ id: transponders.id }).from(transponders).where(and(mine, eq(transponders.number, num)));
  if (existing.length) return { error: `${num} is already in your list` };
  const [{ n }] = await db
    .select({ n: sql<number>`coalesce(max(${transponders.sortOrder}), -1)::int + 1` })
    .from(transponders)
    .where(mine);
  const car = await usableCar(carId);
  const [t] = await db
    .insert(transponders)
    .values({ userId, number: num, classLabel: classLabel.trim().slice(0, 60) || null, brandId: await usableBrand(brandId), sortOrder: n })
    .returning({ id: transponders.id });
  if (car) await setCarFrom(userId, t.id, car, today());
  refresh();
  return { ok: true };
}

export async function updateTransponder(
  id: string,
  patch: { number?: string; classLabel?: string; carId?: string | null; active?: boolean; brandId?: string | null },
  /** For a car change: the day the chip went into that car (your local today). */
  fromDate?: string,
) {
  if (!isUuid(id)) return { error: "Unknown transponder" };
  const userId = await currentUserId();
  const set: Partial<typeof transponders.$inferInsert> = {};
  if (patch.number !== undefined) {
    const num = cleanNumber(patch.number);
    if (num.length < 5 || num.length > 10) return { error: "Transponder numbers are usually 7 digits" };
    set.number = num;
  }
  if (patch.classLabel !== undefined) set.classLabel = patch.classLabel.trim().slice(0, 60) || null;
  let car: string | null | undefined;
  if (patch.carId !== undefined) car = await usableCar(patch.carId);
  if (patch.active !== undefined) set.active = patch.active;
  if (patch.brandId !== undefined) set.brandId = await usableBrand(patch.brandId);
  try {
    if (Object.keys(set).length)
      await db
        .update(transponders)
        .set(set)
        .where(and(eq(transponders.id, id), eq(transponders.userId, userId)));
  } catch {
    return { error: "That number is already in your list" };
  }
  // A car change is dated, so earlier runs stay with the car they were run in
  if (car !== undefined) {
    const [mine] = await db.select({ id: transponders.id }).from(transponders).where(and(eq(transponders.id, id), eq(transponders.userId, userId)));
    if (mine) await setCarFrom(userId, id, car, okDate(fromDate) ? fromDate : today());
  }
  refresh();
  return { ok: true };
}

/** The car this chip was in from a date on (the dashboard's car picker, for the day or event you're looking at). */
export async function setTransponderCar(number: string, carId: string | null, fromDate: string) {
  if (!okDate(fromDate)) return { error: "Pick a date" };
  const userId = await currentUserId();
  const [t] = await db
    .select({ id: transponders.id })
    .from(transponders)
    .where(and(eq(transponders.userId, userId), eq(transponders.number, cleanNumber(number))));
  if (!t) return { error: "That transponder isn't in your list" };
  await setCarFrom(userId, t.id, await usableCar(carId), fromDate);
  refresh();
  return { ok: true };
}

export async function moveTransponderCar(entryId: string, fromDate: string) {
  if (!isUuid(entryId)) return { error: "Unknown entry" };
  const r = await moveEntry(await currentUserId(), entryId, fromDate);
  refresh();
  return r;
}

export async function deleteTransponderCar(entryId: string) {
  if (!isUuid(entryId)) return { error: "Unknown entry" };
  const r = await deleteEntry(await currentUserId(), entryId);
  refresh();
  return r;
}

export async function deleteTransponder(id: string) {
  if (!isUuid(id)) return { error: "Unknown transponder" };
  const userId = await currentUserId();
  await db.delete(transponders).where(and(eq(transponders.id, id), eq(transponders.userId, userId)));
  refresh();
  return { ok: true };
}

/** Timer settings: turnaround between races, race alert, tire sauce timer (null/0 = off). */
export async function saveTimers(v: { turnaroundSec: number; alertMin: number; tireSauceMin: number | null }) {
  const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Math.round(n)));
  if (![v.turnaroundSec, v.alertMin].every(Number.isFinite)) return { error: "Enter numbers" };
  await upsert({
    turnaroundSec: clamp(v.turnaroundSec, 0, 900),
    alertMin: clamp(v.alertMin, 0, 60),
    tireSauceMin: v.tireSauceMin && Number.isFinite(v.tireSauceMin) ? clamp(v.tireSauceMin, 1, 120) : null,
  });
  refresh();
  return { ok: true };
}

/**
 * Add a transponder manufacturer. The admin's additions join the system list
 * everyone sees; a racer's stay private to them. Returns an existing match by name.
 */
export async function addBrand(name: string, system: string) {
  const n = name.trim().slice(0, 60);
  if (!n) return { error: "Enter the manufacturer name" };
  const me = await currentUser();
  const [existing] = await db
    .select({ id: transponderBrands.id })
    .from(transponderBrands)
    .where(and(sql`lower(${transponderBrands.name}) = lower(${n})`, visibleTo(transponderBrands, me.id)));
  if (existing) return { ok: true, id: existing.id };
  const [row] = await db
    .insert(transponderBrands)
    .values({ name: n, system: system.trim().slice(0, 80) || null, builtin: false, ownerId: me.role === "admin" ? null : me.id })
    .returning({ id: transponderBrands.id });
  refresh();
  return { ok: true, id: row.id };
}

/** Remove a manufacturer: racers can remove their own; the admin can also remove non-built-in system ones. */
export async function deleteBrand(id: string) {
  if (!isUuid(id)) return { error: "Unknown manufacturer" };
  const me = await currentUser();
  const scope = me.role === "admin" ? sql`(${transponderBrands.ownerId} is null or ${transponderBrands.ownerId} = ${me.id})` : sql`${transponderBrands.ownerId} = ${me.id}`;
  await db.delete(transponderBrands).where(sql`${transponderBrands.id} = ${id} and not ${transponderBrands.builtin} and ${scope}`);
  refresh();
  return { ok: true };
}
