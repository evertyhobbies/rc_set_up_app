import "server-only";
import { sql } from "drizzle-orm";
import { rows } from "./rows";

// A chassis that hasn't been given its own Summary layout borrows the newest one set up in its family: the same
// manufacturer and model across years (X4 '22 … X4 '26). Values are matched to this sheet by box name, so the
// borrowed layout shows whatever this year's sheet also has.

/** "X4 '22", "X4 2022", "X4" → "x4": the model without its year. */
export function familyBase(name: string) {
  return name
    .replace(/\s*(?:'|’)?\d{2}(?:\d{2})?\s*$/, "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

/** A family key for per-racer Summary choices: "xray|x4". */
export function familyKey(manufacturer: string, name: string) {
  return `${manufacturer.trim().toLowerCase()}|${familyBase(name) || name.trim().toLowerCase()}`;
}

type Donor = { id: string; gearing: unknown; blocks: unknown; label: string };

/** Whether a template has a Summary layout of its own (boxes around the drawing, gearing or blocks). */
async function hasOwnLayout(templateId: string, gearing: unknown, blocks: unknown) {
  if (gearing) return true;
  if (blocks && typeof blocks === "object" && Object.keys(blocks).some((k) => k !== "_off")) return true;
  const [r] = await rows<{ n: number }>(sql`SELECT count(*)::int AS n FROM summary_slots WHERE template_id = ${templateId}`);
  return (r?.n ?? 0) > 0;
}

/** The family layout this template borrows, or null when it has its own (or the family has none). */
export async function summaryDonor(template: { id: string; gearing: unknown; blocks: unknown }): Promise<Donor | null> {
  if (await hasOwnLayout(template.id, template.gearing, template.blocks)) return null;
  const [me] = await rows<{ manufacturer: string; name: string }>(sql`
    SELECT m.manufacturer, m.name FROM setup_templates t JOIN car_models m ON m.id = t.car_model_id WHERE t.id = ${template.id}`);
  if (!me) return null;
  const base = familyBase(me.name);
  if (!base) return null;
  // Everyone's layouts on the family's other chassis, newest model year first
  const list = await rows<{ id: string; gearing: unknown; blocks: unknown; manufacturer: string; name: string; slots: number }>(sql`
    SELECT DISTINCT ON (m.id) t.id, t.gearing, t.blocks, m.manufacturer, m.name,
           (SELECT count(*)::int FROM summary_slots z WHERE z.template_id = t.id) AS slots
      FROM setup_templates t JOIN car_models m ON m.id = t.car_model_id
     WHERE t.owner_id IS NULL AND NOT t.personal AND m.owner_id IS NULL AND t.id <> ${template.id}
       AND lower(m.manufacturer) = lower(${me.manufacturer})
     ORDER BY m.id, t.version DESC`);
  const year = (n: string) => Number((n.match(/(\d{2,4})\s*$/)?.[1] ?? "0").slice(-2));
  const family = list
    .filter((d) => familyBase(d.name) === base)
    .filter((d) => d.slots > 0 || d.gearing || (d.blocks && typeof d.blocks === "object" && Object.keys(d.blocks).some((k) => k !== "_off")))
    .sort((a, b) => year(b.name) - year(a.name) || b.slots - a.slots);
  const d = family[0];
  return d ? { id: d.id, gearing: d.gearing, blocks: d.blocks, label: `${d.manufacturer} ${d.name}` } : null;
}

/**
 * The donor's gearing/blocks json with its field ids swapped for this template's fields of the same key. A field
 * this sheet doesn't have is dropped (the block then isn't shown; parseBlocks needs all of a block's fields).
 */
export async function remapToTemplate(json: unknown, donorId: string, templateId: string): Promise<unknown> {
  if (!json) return json;
  const map = await rows<{ from_id: string; to_id: string | null }>(sql`
    SELECT f.id AS from_id, nf.id AS to_id
      FROM template_fields f JOIN template_sections s ON s.id = f.section_id AND s.template_id = ${donorId}
      LEFT JOIN LATERAL (
        SELECT f2.id FROM template_fields f2 JOIN template_sections s2 ON s2.id = f2.section_id AND s2.template_id = ${templateId}
         WHERE f2.key = f.key LIMIT 1) nf ON true`);
  // Values the app keeps itself (Gearing / Electronics / Tires / Body fields, not PDF boxes) that this sheet
  // doesn't have yet: add them, so the borrowed boxes work here too
  const missing = await rows<{ id: string; skey: string; slabel: string; ssort: number; ssource: string | null }>(sql`
    SELECT f.id, s.key AS skey, s.label AS slabel, s.sort_order AS ssort, s.source AS ssource
      FROM template_fields f JOIN template_sections s ON s.id = f.section_id AND s.template_id = ${donorId}
     WHERE s.source IN ('summary', 'gearing')
       AND NOT EXISTS (SELECT 1 FROM template_fields f2 JOIN template_sections s2 ON s2.id = f2.section_id
                        WHERE s2.template_id = ${templateId} AND f2.key = f.key)`);
  for (const m of missing) {
    const [sec] = await rows<{ id: string }>(sql`
      SELECT id FROM template_sections WHERE template_id = ${templateId} AND key = ${m.skey} LIMIT 1`);
    const sectionId =
      sec?.id ??
      (
        await rows<{ id: string }>(sql`
          INSERT INTO template_sections (template_id, key, label, sort_order, source)
          VALUES (${templateId}, ${m.skey}, ${m.slabel}, ${m.ssort}, ${m.ssource}) RETURNING id`)
      )[0].id;
    const [f] = await rows<{ id: string }>(sql`
      INSERT INTO template_fields (section_id, key, label, unit, type, scope, tier, sort_order)
      SELECT ${sectionId}, key, label, unit, type, scope, tier, sort_order FROM template_fields WHERE id = ${m.id}
      RETURNING id`);
    const hit = map.find((x) => x.from_id === m.id);
    if (hit) hit.to_id = f.id;
  }
  const to = new Map(map.map((m) => [m.from_id, m.to_id]));
  const walk = (v: unknown): unknown => {
    if (typeof v === "string") return to.has(v) ? (to.get(v) ?? undefined) : v;
    if (Array.isArray(v)) return v.map(walk).filter((x) => x !== undefined);
    if (v && typeof v === "object") {
      const out: Record<string, unknown> = {};
      for (const [k, x] of Object.entries(v)) {
        const w = walk(x);
        if (w !== undefined) out[k] = w;
      }
      return out;
    }
    return v;
  };
  return walk(json);
}
