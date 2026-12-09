import "server-only";
import { sql } from "drizzle-orm";
import { rows } from "./rows";
import type { CatalogPart } from "./partCatalog";

export type CatalogPartRow = Required<Pick<CatalogPart, "id" | "category">> &
  CatalogPart & { system: boolean };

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
  }>(sql`
    SELECT id, category, brand, name, details, notes, owner_id FROM catalog_parts
     WHERE (owner_id IS NULL OR owner_id = ${userId}) ${category ? sql`AND category = ${category}` : sql``}
     ORDER BY category, lower(brand), sort_order, lower(name)`);
  return r.map((x) => ({
    id: x.id,
    category: x.category,
    brand: x.brand,
    name: x.name,
    details: x.details ?? {},
    notes: x.notes,
    system: x.owner_id === null,
  }));
}

/** By category. */
export async function catalogByCategory(userId: string) {
  const out: Record<string, CatalogPartRow[]> = {};
  for (const p of await listCatalogParts(userId))
    (out[p.category] ??= []).push(p);
  return out;
}
