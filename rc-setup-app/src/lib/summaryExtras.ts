import "server-only";
import { sql } from "drizzle-orm";
import { parseGearing } from "./gearing";
import { rows } from "./rows";
import { BLOCKS, parseBlocks, parseBlocksOff, type SummaryExtras } from "./summaryBlocks";

/** Gearing and the Electronics/Tires/Body blocks for a template, with the racer's parts and car defaults. */
export async function loadExtras(
  template: { gearing: unknown; blocks: unknown },
  userId: string,
  garageCarId: string | null,
): Promise<SummaryExtras> {
  const blocks = parseBlocks(template.blocks);
  const cats = [
    ...new Set(
      Object.keys(blocks).flatMap((k) =>
        BLOCKS[k as keyof typeof BLOCKS].fields
          .map((f) => f.part)
          .filter(Boolean),
      ),
    ),
  ] as string[];
  const [parts, car] = await Promise.all([
    cats.length
      ? rows<{ category: string; label: string }>(sql`
          SELECT category, trim(coalesce(brand, '') || ' ' || name) AS label FROM parts
           WHERE user_id = ${userId} AND NOT retired AND category IN (${sql.join(
             cats.map((c) => sql`${c}`),
             sql`, `,
           )})
           ORDER BY lower(coalesce(brand, '')), lower(name)`)
      : Promise.resolve([]),
    garageCarId
      ? rows<{
          motor: string | null;
          esc: string | null;
          body: string | null;
        }>(sql`
          SELECT trim(coalesce(pm.brand, '') || ' ' || pm.name) AS motor, trim(coalesce(pe.brand, '') || ' ' || pe.name) AS esc, g.body
            FROM garage_cars g
            LEFT JOIN parts pm ON pm.id = g.motor_part_id
            LEFT JOIN parts pe ON pe.id = g.esc_part_id
           WHERE g.id = ${garageCarId} AND g.user_id = ${userId}`)
      : Promise.resolve([]),
  ]);
  const byCat: Record<string, string[]> = {};
  for (const p of parts) (byCat[p.category] ??= []).push(p.label);
  const c = car[0];
  return {
    gearing: parseGearing(template.gearing),
    blocks,
    off: parseBlocksOff(template.blocks),
    parts: byCat,
    carDefaults: {
      ...(c?.motor ? { motor: c.motor } : {}),
      ...(c?.esc ? { esc: c.esc } : {}),
      ...(c?.body ? { body: c.body } : {}),
    },
  };
}
