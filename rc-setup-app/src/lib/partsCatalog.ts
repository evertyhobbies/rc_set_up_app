import "server-only";
import { sql } from "drizzle-orm";
import { rows } from "./rows";
import type { CatalogPart } from "./partCatalog";

export type CatalogPartRow = Required<Pick<CatalogPart, "id" | "category">> &
  CatalogPart & { system: boolean; photoV: number | null; submittedAt: string | null; reviewNote: string | null };

/** The parts catalog a racer sees (everyone's entries plus their own), optionally one category. */
export async function listCatalogParts(
  userId: string,
  category?: string,
): Promise<CatalogPartRow[]> {
  const r = await rows<{
    id: string;
    category: string;
    brand: string;
    name: string;
    details: Record<string, string> | null;
    notes: string | null;
    owner_id: string | null;
    photo_at: Date | string | null;
    submitted_at: Date | string | null;
    review_note: string | null;
  }>(sql`
    SELECT c.id, c.category, c.brand, c.name, c.details, c.notes, c.owner_id, ph.updated_at AS photo_at, c.submitted_at, c.review_note
      FROM catalog_parts c LEFT JOIN catalog_part_photos ph ON ph.part_id = c.id
     WHERE (c.owner_id IS NULL OR c.owner_id = ${userId}) ${category ? sql`AND c.category = ${category}` : sql``}
     ORDER BY c.category, lower(c.brand), c.sort_order, lower(c.name)`);
  return r.map((x) => ({
    id: x.id,
    category: x.category,
    brand: x.brand,
    name: x.name,
    details: x.details ?? {},
    notes: x.notes,
    system: x.owner_id === null,
    photoV: x.photo_at ? new Date(x.photo_at).getTime() : null,
    submittedAt: x.submitted_at ? new Date(x.submitted_at).toISOString() : null,
    reviewNote: x.review_note,
  }));
}

/** By category. */
export async function catalogByCategory(userId: string) {
  const out: Record<string, CatalogPartRow[]> = {};
  for (const p of await listCatalogParts(userId))
    (out[p.category] ??= []).push(p);
  return out;
}
