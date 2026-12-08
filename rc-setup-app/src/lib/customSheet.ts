import "server-only";
import { asc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { setupValues, templateFields, templateSections } from "@/db/schema";
import { AREA_INFO, AREAS, type Area, type CustomArea, type FieldType } from "./customAreas";
import { valueKey, type SheetValues } from "./sheetValues";

/** A custom sheet's areas with their fields, in order. Missing areas are created. */
export async function loadCustomAreas(templateId: string): Promise<CustomArea[]> {
  let sections = await db.select().from(templateSections).where(eq(templateSections.templateId, templateId));
  const missing = AREAS.filter((a) => !sections.some((s) => s.key === a));
  if (missing.length) {
    await db.insert(templateSections).values(
      missing.map((key) => ({ templateId, key, label: AREA_INFO[key].label, sortOrder: AREAS.indexOf(key), source: "custom" })),
    );
    sections = await db.select().from(templateSections).where(eq(templateSections.templateId, templateId));
  }
  const ids = sections.filter((s) => (AREAS as readonly string[]).includes(s.key)).map((s) => s.id);
  const fields = ids.length
    ? await db.select().from(templateFields).where(inArray(templateFields.sectionId, ids)).orderBy(asc(templateFields.sortOrder), asc(templateFields.label))
    : [];
  return AREAS.map((key) => {
    const s = sections.find((x) => x.key === key)!;
    return {
      key: key as Area,
      sectionId: s.id,
      fields: fields
        .filter((f) => f.sectionId === s.id)
        .map((f) => ({
          id: f.id,
          label: f.label,
          unit: f.unit,
          type: (f.type === "select" || f.type === "text" ? f.type : "number") as FieldType,
          options: Array.isArray(f.options) ? (f.options as string[]) : [],
          side: f.side === "left" || f.side === "right" ? f.side : null,
        })),
    };
  });
}

/** All of a setup's values, keyed "fieldId|corner". */
export async function setupValueMap(setupId: string): Promise<SheetValues> {
  const out: SheetValues = {};
  for (const v of await db.select().from(setupValues).where(eq(setupValues.setupId, setupId)))
    if (v.value !== null) out[valueKey(v.fieldId, v.corner)] = v.value;
  return out;
}
