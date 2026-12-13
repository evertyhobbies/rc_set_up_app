import "server-only";
import { sql } from "drizzle-orm";
import { PICK_CATEGORIES, pickOptions, type PickOption } from "./catalogPicks";
import { parseGearing } from "./gearing";
import { rows } from "./rows";
import { catalogByCategory, type CatalogPartRow } from "./partsCatalog";
import {
  parseBlocks,
  parseBlocksOff,
  type SummaryExtras,
} from "./summaryBlocks";

/**
 * Gearing and the Electronics/Tires/Body blocks for a template, the car's defaults, and the suggestion lists
 * for part pickers and matching sheet boxes: the catalog plus the racer's own parts.
 */
export async function loadExtras(
  template: { gearing: unknown; blocks: unknown },
  userId: string,
  garageCarId: string | null,
): Promise<SummaryExtras> {
  const [parts, car] = await Promise.all([
    rows<{
      category: string;
      brand: string | null;
      name: string;
      details: Record<string, string> | null;
    }>(sql`
      SELECT category, brand, name, details FROM parts
       WHERE user_id = ${userId} AND NOT retired
       ORDER BY lower(coalesce(brand, '')), lower(name)`),
    garageCarId
      ? rows<{
          motor: string | null;
          esc: string | null;
          body: string | null;
        }>(sql`
          SELECT trim(coalesce(pm.brand, '') || ' ' || pm.name) AS motor, trim(coalesce(pe.brand, '') || ' ' || pe.name) AS esc, g.body
            FROM garage_cars g
            LEFT JOIN catalog_parts pm ON pm.id = g.motor_catalog_id
            LEFT JOIN catalog_parts pe ON pe.id = g.esc_catalog_id
           WHERE g.id = ${garageCarId} AND g.user_id = ${userId}`)
      : Promise.resolve([]),
  ]);
  return {
    gearing: parseGearing(template.gearing),
    blocks: parseBlocks(template.blocks),
    off: parseBlocksOff(template.blocks),
    picks: picksFor(parts, await catalogByCategory(userId)),
    carDefaults: car[0]
      ? {
          ...(car[0].motor ? { motor: car[0].motor } : {}),
          ...(car[0].esc ? { esc: car[0].esc } : {}),
          ...(car[0].body ? { body: car[0].body } : {}),
        }
      : {},
  };
}

/** Suggestions by category: catalog + own parts for the catalog's kinds, own parts for the rest (motors, ESCs…). */
function picksFor(
  parts: {
    category: string;
    brand: string | null;
    name: string;
    details: Record<string, string> | null;
  }[],
  catalog: Record<string, CatalogPartRow[]>,
) {
  const mine = new Map<
    string,
    { brand: string | null; name: string; details: Record<string, string> }[]
  >();
  for (const p of parts)
    mine.set(p.category, [
      ...(mine.get(p.category) ?? []),
      { brand: p.brand, name: p.name, details: p.details ?? {} },
    ]);
  const out: Record<string, PickOption[]> = {};
  for (const c of PICK_CATEGORIES)
    out[c] = pickOptions(c, mine.get(c) ?? [], catalog[c] ?? []);
  for (const [c, list] of mine)
    if (!out[c])
      out[c] = list.map((p) => ({
        value: `${p.brand ?? ""} ${p.name}`.trim(),
        label: p.brand ?? "",
      }));
  return out;
}
