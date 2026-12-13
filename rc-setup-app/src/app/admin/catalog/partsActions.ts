"use server";

import { sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { currentUser, type CurrentUser } from "@/lib/currentUser";
import { canEditRow } from "@/lib/catalog";
import { partKind } from "@/lib/partKinds";
import { canonicalBrand, tidyName } from "@/lib/partNames";
import { rows, isUuid } from "@/lib/rows";

type Res = { ok?: boolean; error?: string };
// New parts go after what's there (lists keep their order: lightest oil first, and so on)
const NEXT_ORDER = sql`(SELECT coalesce(max(sort_order), 0) + 1 FROM catalog_parts)`;
export type CatalogPartInput = {
  category: string;
  brand: string;
  name: string;
  details: Record<string, string>;
  notes: string;
};

function refresh() {
  revalidatePath("/admin/parts-catalog");
  revalidatePath("/admin/parts");
  revalidatePath("/garage", "layout");
}

/** Clean one entry against its category's fields. */
export async function cleanCatalogPart(input: CatalogPartInput) {
  const c = clean(input);
  return "error" in c ? c : { value: await standardize(c.value) };
}

function clean(input: CatalogPartInput) {
  const kind = partKind(input.category);
  if (!kind) return { error: "Unknown category" } as const;
  const name = String(input.name ?? "")
    .trim()
    .slice(0, 120);
  if (!name) return { error: "Give it a name" } as const;
  const details: Record<string, string> = {};
  for (const f of kind.fields) {
    const v = String(input.details?.[f.key] ?? "").trim();
    if (v) details[f.key] = v.slice(0, f.multiline ? 2000 : 120);
  }
  return {
    value: {
      category: kind.key,
      brand: String(input.brand ?? "")
        .trim()
        .slice(0, 60),
      name,
      details,
      notes:
        String(input.notes ?? "")
          .trim()
          .slice(0, 1000) || null,
    },
  } as const;
}

/** Brands everyone's list already uses for a category, plus the usual ones. */
export async function knownBrands(category: string): Promise<string[]> {
  const r = await rows<{ brand: string }>(
    sql`SELECT DISTINCT brand FROM catalog_parts WHERE owner_id IS NULL AND category = ${category} AND brand <> ''`,
  );
  return [...new Set([...r.map((x) => x.brand), ...(partKind(category)?.brands ?? [])])];
}

/** Snap the brand to the catalog's spelling and tidy the name, so entries read the same way. */
async function standardize<T extends { category: string; brand: string; name: string }>(v: T): Promise<T> {
  const { brand } = canonicalBrand(v.brand, await knownBrands(v.category));
  return { ...v, brand, name: tidyName(v.name, brand) || v.name };
}

/** Details compared regardless of key order (jsonb reorders keys). */
const stable = (d: Record<string, string>) =>
  JSON.stringify(Object.entries(d).sort(([a], [b]) => a.localeCompare(b)));

/** Admins edit everyone's catalog; other racers add to their own. */
const ownerFor = (me: CurrentUser) => (me.role === "admin" ? null : me.id);

export async function saveCatalogPart(
  id: string | null,
  input: CatalogPartInput,
): Promise<Res> {
  const me = await currentUser();
  const c = clean(input);
  if ("error" in c) return { error: c.error ?? "Bad part" };
  const v = await standardize(c.value);
  try {
    if (id) {
      if (!isUuid(id)) return { error: "Unknown part" };
      const [row] = await rows<{ owner_id: string | null }>(
        sql`SELECT owner_id FROM catalog_parts WHERE id = ${id}`,
      );
      if (!row || !canEditRow(me, row.owner_id))
        return { error: "You can't change this part" };
      await rows(sql`
        UPDATE catalog_parts SET category = ${v.category}, brand = ${v.brand}, name = ${v.name}, details = ${JSON.stringify(v.details)}::jsonb,
               notes = ${v.notes}, updated_at = now()
         WHERE id = ${id}`);
    } else {
      await rows(sql`
        INSERT INTO catalog_parts (category, brand, name, details, notes, owner_id, sort_order)
        VALUES (${v.category}, ${v.brand}, ${v.name}, ${JSON.stringify(v.details)}::jsonb, ${v.notes}, ${ownerFor(me)}, ${NEXT_ORDER})`);
    }
  } catch (e) {
    if (String(e).includes("catalog_parts_key"))
      return { error: `${v.brand} ${v.name} is already in the catalog` };
    throw e;
  }
  refresh();
  return { ok: true };
}

export async function deleteCatalogPart(id: string): Promise<Res> {
  if (!isUuid(id)) return { error: "Unknown part" };
  const me = await currentUser();
  const [row] = await rows<{ owner_id: string | null }>(
    sql`SELECT owner_id FROM catalog_parts WHERE id = ${id}`,
  );
  if (!row || !canEditRow(me, row.owner_id))
    return { error: "You can't change this part" };
  await rows(sql`DELETE FROM catalog_parts WHERE id = ${id}`);
  refresh();
  return { ok: true };
}

export type ImportResult = {
  added: number;
  updated: number;
  unchanged: number;
  errors: { line: number; message: string }[];
};

/**
 * Bulk upload. A row matching an entry (same category, brand, name and part #) updates it; others are added.
 * With `dryRun` nothing is written and the counts preview what would happen.
 */
export async function importCatalogParts(
  parts: (CatalogPartInput & { line: number })[],
  dryRun: boolean,
): Promise<ImportResult> {
  const me = await currentUser();
  const owner = ownerFor(me);
  const res: ImportResult = { added: 0, updated: 0, unchanged: 0, errors: [] };
  if (parts.length > 2000)
    return {
      ...res,
      errors: [{ line: 0, message: "Up to 2,000 rows per upload" }],
    };

  const existing = await rows<{
    id: string;
    category: string;
    brand: string;
    name: string;
    details: Record<string, string>;
    notes: string | null;
  }>(sql`
    SELECT id, category, brand, name, details, notes FROM catalog_parts WHERE owner_id IS NOT DISTINCT FROM ${owner}`);
  const keyOf = (p: {
    category: string;
    brand: string;
    name: string;
    details: Record<string, string>;
  }) =>
    [
      p.category,
      p.brand.toLowerCase(),
      p.name.toLowerCase(),
      p.details.partNo ?? "",
    ].join("|");
  const byKey = new Map(existing.map((e) => [keyOf(e), e]));
  const seen = new Set<string>();

  for (const p of parts) {
    const c = clean(p);
    if ("error" in c) {
      res.errors.push({ line: p.line, message: c.error ?? "Bad row" });
      continue;
    }
    const v = c.value;
    const k = keyOf(v);
    if (seen.has(k)) {
      res.errors.push({
        line: p.line,
        message: `Repeats an earlier row (${v.brand} ${v.name})`,
      });
      continue;
    }
    seen.add(k);
    const e = byKey.get(k);
    if (e) {
      const same =
        stable(e.details ?? {}) === stable(v.details) &&
        (e.notes ?? null) === v.notes;
      if (same) {
        res.unchanged++;
        continue;
      }
      res.updated++;
      if (!dryRun)
        await rows(
          sql`UPDATE catalog_parts SET details = ${JSON.stringify(v.details)}::jsonb, notes = ${v.notes}, updated_at = now() WHERE id = ${e.id}`,
        );
    } else {
      res.added++;
      if (!dryRun)
        await rows(sql`
          INSERT INTO catalog_parts (category, brand, name, details, notes, owner_id, sort_order)
          VALUES (${v.category}, ${v.brand}, ${v.name}, ${JSON.stringify(v.details)}::jsonb, ${v.notes}, ${owner}, ${NEXT_ORDER})
          ON CONFLICT DO NOTHING`);
    }
  }
  if (!dryRun) refresh();
  return res;
}

/**
 * Add a part from a picker (e.g. a motor while adding a garage car) and hand back its id to select. A racer's entry
 * is their own; an admin's is everyone's. If it's already in the catalog they can see, that entry is used.
 */
export async function addCatalogPartFromPicker(
  input: CatalogPartInput,
): Promise<{ id?: string; error?: string }> {
  const me = await currentUser();
  const c = clean(input);
  if ("error" in c) return { error: c.error ?? "Bad part" };
  const v = await standardize(c.value);
  const owner = ownerFor(me);
  const existing = async () =>
    (
      await rows<{ id: string }>(sql`
        SELECT id FROM catalog_parts
         WHERE category = ${v.category} AND lower(brand) = lower(${v.brand}) AND lower(name) = lower(${v.name})
           AND (owner_id IS NULL OR owner_id = ${me.id})
         ORDER BY owner_id NULLS FIRST LIMIT 1`)
    )[0]?.id;
  const found = await existing();
  if (found) return { id: found };
  try {
    const [row] = await rows<{ id: string }>(sql`
      INSERT INTO catalog_parts (category, brand, name, details, notes, owner_id, sort_order)
      VALUES (${v.category}, ${v.brand}, ${v.name}, ${JSON.stringify(v.details)}::jsonb, ${v.notes}, ${owner}, ${NEXT_ORDER})
      RETURNING id`);
    refresh();
    return { id: row.id };
  } catch (e) {
    if (String(e).includes("catalog_parts_key")) {
      const id = await existing();
      if (id) return { id };
    }
    throw e;
  }
}
