"use server";

import { eq, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { racerSettings, transponderBrands, transponders } from "@/db/schema";
import { isSlug } from "@/lib/liverc";
import { isUuid } from "@/lib/rows";

function refresh() {
  revalidatePath("/racer");
  revalidatePath("/racer/settings");
  revalidatePath("/admin/transponders");
  revalidatePath("/admin");
}

async function upsert(values: Partial<typeof racerSettings.$inferInsert>) {
  await db
    .insert(racerSettings)
    .values({ id: "me", ...values, updatedAt: new Date() })
    .onConflictDoUpdate({ target: racerSettings.id, set: { ...values, updatedAt: new Date() } });
}

/** Follow a LiveRC track (clears the event when the track changes). */
export async function saveTrack(slug: string, name: string) {
  if (!isSlug(slug)) return { error: "Pick a track from the list" };
  await upsert({ trackSlug: slug.toLowerCase(), trackName: name.slice(0, 120), eventId: null, eventName: null, eventDate: null });
  refresh();
  return { ok: true };
}

export async function saveEvent(id: string | null, name: string | null, date: string | null) {
  if (id !== null && !/^\d+$/.test(id)) return { error: "Pick an event from the list" };
  await upsert({
    eventId: id,
    eventName: name ? name.slice(0, 160) : null,
    eventDate: date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : null,
  });
  refresh();
  return { ok: true };
}

function cleanNumber(n: string) {
  return n.replace(/\D/g, "");
}

export async function addTransponder(number: string, classLabel: string, carModelId: string | null, brandId: string | null = null) {
  const num = cleanNumber(number);
  if (num.length < 5 || num.length > 10) return { error: "Transponder numbers are usually 7 digits" };
  const existing = await db.select({ id: transponders.id }).from(transponders).where(eq(transponders.number, num));
  if (existing.length) return { error: `${num} is already in your list` };
  const [{ n }] = await db.select({ n: sql<number>`coalesce(max(${transponders.sortOrder}), -1)::int + 1` }).from(transponders);
  await db.insert(transponders).values({
    number: num,
    classLabel: classLabel.trim().slice(0, 60) || null,
    carModelId: carModelId && isUuid(carModelId) ? carModelId : null,
    brandId: brandId && isUuid(brandId) ? brandId : null,
    sortOrder: n,
  });
  refresh();
  return { ok: true };
}

export async function updateTransponder(
  id: string,
  patch: { number?: string; classLabel?: string; carModelId?: string | null; active?: boolean; brandId?: string | null },
) {
  if (!isUuid(id)) return { error: "Unknown transponder" };
  const set: Partial<typeof transponders.$inferInsert> = {};
  if (patch.number !== undefined) {
    const num = cleanNumber(patch.number);
    if (num.length < 5 || num.length > 10) return { error: "Transponder numbers are usually 7 digits" };
    set.number = num;
  }
  if (patch.classLabel !== undefined) set.classLabel = patch.classLabel.trim().slice(0, 60) || null;
  if (patch.carModelId !== undefined) set.carModelId = patch.carModelId && isUuid(patch.carModelId) ? patch.carModelId : null;
  if (patch.active !== undefined) set.active = patch.active;
  if (patch.brandId !== undefined) set.brandId = patch.brandId && isUuid(patch.brandId) ? patch.brandId : null;
  try {
    await db.update(transponders).set(set).where(eq(transponders.id, id));
  } catch {
    return { error: "That number is already in your list" };
  }
  refresh();
  return { ok: true };
}

export async function deleteTransponder(id: string) {
  if (!isUuid(id)) return { error: "Unknown transponder" };
  await db.delete(transponders).where(eq(transponders.id, id));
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

/** Add a transponder manufacturer to the lookup list (or return the existing one with that name). */
export async function addBrand(name: string, system: string) {
  const n = name.trim().slice(0, 60);
  if (!n) return { error: "Enter the manufacturer name" };
  const existing = await db
    .select({ id: transponderBrands.id })
    .from(transponderBrands)
    .where(sql`lower(${transponderBrands.name}) = lower(${n})`);
  if (existing.length) return { ok: true, id: existing[0].id };
  const [row] = await db
    .insert(transponderBrands)
    .values({ name: n, system: system.trim().slice(0, 80) || null, builtin: false })
    .returning({ id: transponderBrands.id });
  refresh();
  return { ok: true, id: row.id };
}

/** Remove a manufacturer you added (built-in ones stay). Transponders using it keep their number. */
export async function deleteBrand(id: string) {
  if (!isUuid(id)) return { error: "Unknown manufacturer" };
  await db.delete(transponderBrands).where(sql`${transponderBrands.id} = ${id} and not ${transponderBrands.builtin}`);
  refresh();
  return { ok: true };
}
