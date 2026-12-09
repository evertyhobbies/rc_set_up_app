"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { garageCars, parts } from "@/db/schema";
import { currentUserId } from "@/lib/currentUser";
import { partKind } from "@/lib/partKinds";
import { isUuid } from "@/lib/rows";

type Result = { ok?: boolean; error?: string };
export type PartInput = {
  brand: string;
  name: string;
  details: Record<string, string>;
  qty: number;
  carId: string | null; // garage car
  notes: string;
};

const clean = (s: unknown, max = 80) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, max);
// Multi-line text: keep line breaks, tidy spaces and blank runs
const cleanLong = (s: unknown) =>
  String(s ?? "")
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, 1500);

/** One of the racer's garage cars → its id and chassis, or nulls. */
async function usableCar(id: string | null) {
  if (!id || !isUuid(id)) return { garageCarId: null, carModelId: null };
  const userId = await currentUserId();
  const [c] = await db
    .select({ id: garageCars.id, chassis: garageCars.chassisModelId })
    .from(garageCars)
    .where(and(eq(garageCars.id, id), eq(garageCars.userId, userId)));
  return { garageCarId: c?.id ?? null, carModelId: c?.chassis ?? null };
}

async function normalize(category: string, p: PartInput) {
  const kind = partKind(category);
  if (!kind) return { error: "Unknown part type" } as const;
  const name = clean(p.name);
  if (!name) return { error: `Enter the ${kind.one}'s name` } as const;
  const details: Record<string, string> = {};
  for (const f of kind.fields) {
    const v = f.multiline ? cleanLong(p.details?.[f.key]) : clean(p.details?.[f.key], 60);
    if (v) details[f.key] = v;
  }
  const qty = Math.max(0, Math.min(999, Math.round(Number(p.qty) || 0)));
  return {
    row: {
      brand: clean(p.brand, 60) || null,
      name,
      details,
      qty,
      ...(await usableCar(p.carId)),
      notes: clean(p.notes, 500) || null,
    },
  } as const;
}

function refresh() {
  revalidatePath("/admin/parts");
  revalidatePath("/admin");
}

export async function addPart(category: string, input: PartInput): Promise<Result> {
  const n = await normalize(category, input);
  if ("error" in n) return { error: n.error };
  await db.insert(parts).values({ ...n.row, category, userId: await currentUserId() });
  refresh();
  return { ok: true };
}

export async function updatePart(id: string, category: string, input: PartInput): Promise<Result> {
  if (!isUuid(id)) return { error: "Unknown part" };
  const n = await normalize(category, input);
  if ("error" in n) return { error: n.error };
  await db
    .update(parts)
    .set({ ...n.row, updatedAt: new Date() })
    .where(and(eq(parts.id, id), eq(parts.userId, await currentUserId())));
  refresh();
  return { ok: true };
}

export async function setPartRetired(id: string, retired: boolean): Promise<Result> {
  if (!isUuid(id)) return { error: "Unknown part" };
  await db
    .update(parts)
    .set({ retired, updatedAt: new Date() })
    .where(and(eq(parts.id, id), eq(parts.userId, await currentUserId())));
  refresh();
  return { ok: true };
}

export async function setPartQty(id: string, qty: number): Promise<Result> {
  if (!isUuid(id)) return { error: "Unknown part" };
  await db
    .update(parts)
    .set({ qty: Math.max(0, Math.min(999, Math.round(qty))), updatedAt: new Date() })
    .where(and(eq(parts.id, id), eq(parts.userId, await currentUserId())));
  refresh();
  return { ok: true };
}

export async function deletePart(id: string): Promise<Result> {
  if (!isUuid(id)) return { error: "Unknown part" };
  await db.delete(parts).where(and(eq(parts.id, id), eq(parts.userId, await currentUserId())));
  refresh();
  return { ok: true };
}
