import { sql } from "drizzle-orm";
import { rows } from "@/lib/rows";
import { familyBase } from "@/lib/summaryFamily";

export type Drawing = {
  id: string;
  name: string;
  url: string;
  width: number;
  height: number;
  style: "line" | "original";
  frontAxle: number;
  rearAxle: number;
  /** Set when the chassis has none picked and uses its family's: that chassis's name */
  borrowedFrom?: string;
};

type Row = {
  id: string;
  name: string;
  width: number;
  height: number;
  style: string;
  front_axle: number;
  rear_axle: number;
  updated_at: Date | string;
};

export const drawingUrl = (id: string, updatedAt: Date | string) => `/api/drawings/${id}?v=${new Date(updatedAt).getTime()}`;

export const toDrawing = (d: Row, borrowedFrom?: string): Drawing => ({
  id: d.id,
  name: d.name,
  url: drawingUrl(d.id, d.updated_at),
  width: d.width,
  height: d.height,
  style: d.style === "original" ? "original" : "line",
  frontAxle: d.front_axle,
  rearAxle: d.rear_axle,
  ...(borrowedFrom ? { borrowedFrom } : {}),
});

/**
 * The chassis's Summary drawing (without the image bytes): the one picked from the library, otherwise the one its
 * family uses (newest model year: X4 '22 → X4 '26's), otherwise null for the standard chassis.
 */
export async function getDrawing(carModelId: string): Promise<Drawing | null> {
  try {
    return await findDrawing(carModelId);
  } catch {
    return null; // the library isn't there yet (migration 0039)
  }
}

async function findDrawing(carModelId: string): Promise<Drawing | null> {
  const [m] = await rows<{ manufacturer: string; name: string; drawing_id: string | null }>(sql`
    SELECT manufacturer, name, drawing_id FROM car_models WHERE id = ${carModelId}`);
  if (!m) return null;
  if (m.drawing_id) {
    const [d] = await rows<Row>(sql`
      SELECT id, name, width, height, style, front_axle, rear_axle, updated_at FROM summary_drawings WHERE id = ${m.drawing_id}`);
    if (d) return toDrawing(d);
  }
  const base = familyBase(m.name);
  if (!base) return null;
  const family = await rows<Row & { model: string }>(sql`
    SELECT d.id, d.name, d.width, d.height, d.style, d.front_axle, d.rear_axle, d.updated_at, c.manufacturer || ' ' || c.name AS model
      FROM car_models c JOIN summary_drawings d ON d.id = c.drawing_id
     WHERE c.owner_id IS NULL AND c.id <> ${carModelId} AND lower(c.manufacturer) = lower(${m.manufacturer})`);
  const year = (n: string) => Number((n.match(/(\d{2,4})\s*$/)?.[1] ?? "0").slice(-2));
  const pick = family.filter((f) => familyBase(f.model.slice(m.manufacturer.length + 1)) === base).sort((a, b) => year(b.model) - year(a.model))[0];
  return pick ? toDrawing(pick, pick.model) : null;
}

/** The library, for pickers: every drawing with the chassis that use it. */
export async function listDrawings() {
  const list = await rows<Row & { used_by: string[] | null }>(sql`
    SELECT d.id, d.name, d.width, d.height, d.style, d.front_axle, d.rear_axle, d.updated_at,
           (SELECT array_agg(c.manufacturer || ' ' || c.name ORDER BY c.manufacturer, c.name) FROM car_models c WHERE c.drawing_id = d.id) AS used_by
      FROM summary_drawings d ORDER BY lower(d.name)`).catch(() => []); // none until migration 0039
  return list.map((d) => ({ ...toDrawing(d), usedBy: d.used_by ?? [] }));
}
