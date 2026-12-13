"use server";

import { sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { currentUser } from "@/lib/currentUser";
import { likelyDuplicates } from "@/lib/partNames";
import { rows, isUuid } from "@/lib/rows";
import { cleanCatalogPart, type CatalogPartInput } from "@/app/admin/catalog/partsActions";

type Res = { ok?: boolean; error?: string; mergedInto?: string };
type PartRow = {
  id: string;
  category: string;
  brand: string;
  name: string;
  details: Record<string, string>;
  owner_id: string | null;
  submitted_at: Date | null;
};

function refresh() {
  revalidatePath("/admin/parts-catalog");
  revalidatePath("/admin/part-requests");
  revalidatePath("/admin");
  revalidatePath("/garage", "layout");
}

const one = async (id: string) =>
  isUuid(id)
    ? (
        await rows<PartRow>(
          sql`SELECT id, category, brand, name, details, owner_id, submitted_at FROM catalog_parts WHERE id = ${id}`,
        )
      )[0]
    : undefined;

const everyones = (category: string) =>
  rows<PartRow>(sql`
    SELECT id, category, brand, name, details, owner_id, submitted_at FROM catalog_parts
     WHERE owner_id IS NULL AND category = ${category}`);

/**
 * Point everything that uses `from` at `to` (garage motors/ESCs, saved prep tires and sauce), keep its photo if
 * `to` has none, then delete `from`. Setup sheets hold the part's text, not its id, so they're unaffected.
 */
async function repoint(from: string, to: string) {
  await rows(sql`UPDATE garage_cars SET motor_catalog_id = ${to} WHERE motor_catalog_id = ${from}`);
  await rows(sql`UPDATE garage_cars SET esc_catalog_id = ${to} WHERE esc_catalog_id = ${from}`);
  for (const path of [["sauce", "id"], ["front", "tire", "id"], ["rear", "tire", "id"]]) {
    const p = `{${path.join(",")}}`;
    await rows(sql`
      UPDATE practice_preps SET data = jsonb_set(data, ${p}::text[], to_jsonb(${to}::text))
       WHERE data #>> ${p}::text[] = ${from}`);
  }
  await rows(sql`
    UPDATE catalog_part_photos SET part_id = ${to}
     WHERE part_id = ${from} AND NOT EXISTS (SELECT 1 FROM catalog_part_photos WHERE part_id = ${to})`);
  await rows(sql`DELETE FROM catalog_parts WHERE id = ${from}`);
}

/** Racers' own copies of a part now in everyone's list fold into it, so nobody keeps a duplicate. */
async function foldCopies(target: PartRow) {
  const copies = await rows<PartRow>(sql`
    SELECT id, category, brand, name, details, owner_id, submitted_at FROM catalog_parts
     WHERE owner_id IS NOT NULL AND category = ${target.category} AND lower(brand) = lower(${target.brand})`);
  for (const c of copies) {
    const dup = likelyDuplicates(c, [target]).find((d) => d.why === "same part #" || d.why === "same name");
    if (dup) await repoint(c.id, target.id);
  }
}

// ---------------------------------------------------------------------------------------------- racers

/**
 * Suggest one of your own parts for everyone's list. If it's already there (same part # or name), your entry
 * simply switches to that one and nothing goes to the admin.
 */
export async function requestCatalogPart(id: string): Promise<Res> {
  const me = await currentUser();
  const p = await one(id);
  if (!p || p.owner_id !== me.id) return { error: "Only your own parts can be suggested" };
  const dup = likelyDuplicates(p, await everyones(p.category)).find(
    (d) => d.why === "same part #" || d.why === "same name",
  );
  if (dup) {
    await repoint(p.id, dup.part.id);
    refresh();
    return { ok: true, mergedInto: `${dup.part.brand} ${dup.part.name}`.trim() };
  }
  await rows(sql`UPDATE catalog_parts SET submitted_at = now(), review_note = NULL WHERE id = ${id}`);
  refresh();
  return { ok: true };
}

export async function withdrawCatalogPartRequest(id: string): Promise<Res> {
  const me = await currentUser();
  const p = await one(id);
  if (!p || p.owner_id !== me.id) return { error: "Unknown part" };
  await rows(sql`UPDATE catalog_parts SET submitted_at = NULL WHERE id = ${id}`);
  refresh();
  return { ok: true };
}

// ---------------------------------------------------------------------------------------------- admin

async function pendingForAdmin(id: string) {
  const me = await currentUser();
  if (me.role !== "admin") return { error: "Admins only" } as const;
  const p = await one(id);
  if (!p || p.owner_id === null || !p.submitted_at) return { error: "That request is no longer waiting" } as const;
  return { p } as const;
}

/** Approve, with the admin's edits: the part joins everyone's list, and racers' copies of it fold in. */
export async function approveCatalogPartRequest(id: string, input: CatalogPartInput): Promise<Res> {
  const r = await pendingForAdmin(id);
  if ("error" in r) return { error: r.error };
  const c = await cleanCatalogPart({ ...input, category: r.p.category });
  if ("error" in c) return { error: c.error ?? "Bad part" };
  const v = c.value;
  try {
    await rows(sql`
      UPDATE catalog_parts
         SET brand = ${v.brand}, name = ${v.name}, details = ${JSON.stringify(v.details)}::jsonb, notes = ${v.notes},
             owner_id = NULL, submitted_at = NULL, review_note = NULL, updated_at = now(),
             sort_order = (SELECT coalesce(max(sort_order), 0) + 1 FROM catalog_parts)
       WHERE id = ${id}`);
  } catch (e) {
    if (String(e).includes("catalog_parts_key"))
      return { error: `${v.brand} ${v.name} is already in everyone's list. Merge into it instead.` };
    throw e;
  }
  const approved = await one(id);
  if (approved) await foldCopies(approved);
  refresh();
  return { ok: true };
}

/** It's a duplicate: the racer's entry (and anything using it) switches to the one already in everyone's list. */
export async function mergeCatalogPartRequest(id: string, intoId: string): Promise<Res> {
  const r = await pendingForAdmin(id);
  if ("error" in r) return { error: r.error };
  const into = await one(intoId);
  if (!into || into.owner_id !== null || into.category !== r.p.category) return { error: "Pick a part from everyone's list" };
  await repoint(id, intoId);
  refresh();
  return { ok: true };
}

/** Decline: it stays the racer's own part, with the admin's note shown beside it. */
export async function declineCatalogPartRequest(id: string, note: string): Promise<Res> {
  const r = await pendingForAdmin(id);
  if ("error" in r) return { error: r.error };
  const n = String(note ?? "").trim().slice(0, 300) || "Not added to everyone's list.";
  await rows(sql`UPDATE catalog_parts SET submitted_at = NULL, review_note = ${n} WHERE id = ${id}`);
  refresh();
  return { ok: true };
}
