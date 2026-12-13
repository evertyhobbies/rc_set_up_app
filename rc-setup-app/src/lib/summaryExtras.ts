import "server-only";
import { remapToTemplate, summaryDonor } from "./summaryFamily";
import { brandAndNameSql } from "@/lib/partLabelSql";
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
 * for part pickers and matching sheet boxes: the parts catalog (everyone's entries + the racer's own).
 */
export async function loadExtras(
  template: { id?: string; gearing: unknown; blocks: unknown },
  userId: string,
  garageCarId: string | null,
): Promise<SummaryExtras> {
  // No layout of its own: the family's (newest model year), with its boxes matched to this sheet by key
  if (template.id) {
    const donor = await summaryDonor({ id: template.id, gearing: template.gearing, blocks: template.blocks });
    if (donor)
      template = {
        id: template.id,
        gearing: await remapToTemplate(donor.gearing, donor.id, template.id),
        blocks: await remapToTemplate(donor.blocks, donor.id, template.id),
      };
  }
  const [catalog, car] = await Promise.all([
    catalogByCategory(userId),
    garageCarId
      ? rows<{
          motor: string | null;
          esc: string | null;
          body: string | null;
        }>(sql`
          SELECT ${brandAndNameSql("pm")} AS motor, ${brandAndNameSql("pe")} AS esc, g.body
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
    picks: picksFor(catalog),
    carDefaults: car[0]
      ? {
          ...(car[0].motor ? { motor: car[0].motor } : {}),
          ...(car[0].esc ? { esc: car[0].esc } : {}),
          ...(car[0].body ? { body: car[0].body } : {}),
        }
      : {},
  };
}

/** Suggestions by category, from the parts catalog (everyone's entries + the racer's own). */
function picksFor(catalog: Record<string, CatalogPartRow[]>) {
  const out: Record<string, PickOption[]> = {};
  for (const c of new Set<string>([...PICK_CATEGORIES, ...Object.keys(catalog)]))
    out[c] = pickOptions(c, [], catalog[c] ?? []);
  return out;
}
