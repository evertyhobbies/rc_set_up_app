"use server";

import { and, desc, eq, isNull, max } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/db";
import { carModels, setupTemplates, setupValues, templateFields, templateSections } from "@/db/schema";
import { canEditModel, canEditTemplate, canSeeModel, currentUser } from "@/lib/currentUser";
import { personalTemplate } from "@/lib/layouts";
import { AREA_INFO, AREAS, type Area, type FieldType } from "@/lib/customAreas";
import { isUuid } from "@/lib/rows";

type Res = { ok?: boolean; error?: string };
export type FieldInput = { label: string; unit: string; type: FieldType; options: string[]; side?: "left" | "right" | null };

const clean = (s: unknown, n = 40) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, n);

/**
 * Start a custom setup sheet for a model. If the model already has a PDF sheet, a new template
 * version replaces it (the PDF sheet and values entered on it stay in the database, just unused).
 */
export async function createCustomSheet(carModelId: string) {
  if (!isUuid(carModelId)) throw new Error("Not allowed");
  if (!(await canEditModel(carModelId))) {
    // A racer: a custom sheet as their own version of this chassis's layout
    if (!(await canSeeModel(carModelId))) throw new Error("Not allowed");
    const me = await currentUser();
    const mine = await personalTemplate(me.id, carModelId);
    if (!mine) throw new Error("Customize this chassis's layout first");
    const values = { custom: true, sheetName: "Custom setup sheet", sheetFilename: null };
    if (!mine.sheetName) await db.update(setupTemplates).set(values).where(eq(setupTemplates.id, mine.id));
    else if (!mine.custom) {
      // Replacing a PDF sheet: a fresh custom version; the PDF one is kept, retired
      await db.insert(setupTemplates).values({
        carModelId,
        version: 1,
        name: mine.name,
        ownerId: me.id,
        personal: true,
        basedOn: mine.basedOn,
        basedOnHash: mine.basedOnHash,
        ...values,
      });
      await db.update(setupTemplates).set({ retiredAt: new Date() }).where(eq(setupTemplates.id, mine.id));
    }
    revalidatePath("/garage", "layout");
    redirect(`/admin/models/${carModelId}/builder`);
  }
  const [model] = await db.select().from(carModels).where(eq(carModels.id, carModelId));
  const [latest] = await db
    .select()
    .from(setupTemplates)
    .where(and(eq(setupTemplates.carModelId, carModelId), isNull(setupTemplates.ownerId)))
    .orderBy(desc(setupTemplates.version))
    .limit(1);
  const values = { custom: true, sheetName: "Custom setup sheet", sheetFilename: null };
  if (latest?.custom) {
    // already custom
  } else if (latest && !latest.sheetName) {
    await db.update(setupTemplates).set(values).where(eq(setupTemplates.id, latest.id));
  } else {
    await db.insert(setupTemplates).values({
      carModelId,
      version: (latest?.version ?? 0) + 1,
      name: `${model?.manufacturer ?? ""} ${model?.name ?? ""} — custom`.trim(),
      ...values,
    });
  }
  revalidatePath("/garage", "layout");
  redirect(`/admin/models/${carModelId}/builder`);
}

async function sectionFor(sectionId: string) {
  if (!isUuid(sectionId)) return null;
  const [s] = await db
    .select({ id: templateSections.id, key: templateSections.key, templateId: setupTemplates.id, modelId: setupTemplates.carModelId, custom: setupTemplates.custom })
    .from(templateSections)
    .innerJoin(setupTemplates, eq(setupTemplates.id, templateSections.templateId))
    .where(eq(templateSections.id, sectionId));
  if (!s || !s.custom || !(AREAS as readonly string[]).includes(s.key) || !(await canEditTemplate(s.templateId))) return null;
  return s;
}

async function fieldFor(fieldId: string) {
  if (!isUuid(fieldId)) return null;
  const [f] = await db.select().from(templateFields).where(eq(templateFields.id, fieldId));
  if (!f) return null;
  const s = await sectionFor(f.sectionId);
  return s ? { field: f, section: s } : null;
}

function normalize(input: FieldInput, area: Area) {
  const label = clean(input.label);
  if (!label) return { error: "Give the setting a name" } as const;
  const type: FieldType = input.type === "select" || input.type === "text" ? input.type : "number";
  const options = type === "select" ? [...new Set((input.options ?? []).map((o) => clean(o, 30)).filter(Boolean))].slice(0, 30) : [];
  if (type === "select" && options.length < 2) return { error: "A list needs at least two choices" } as const;
  const side = AREA_INFO[area].wheels.length && (input.side === "left" || input.side === "right") ? input.side : null;
  return { label, unit: clean(input.unit, 10) || null, type, options: options.length ? options : null, side } as const;
}

const keyOf = (label: string) => `${label.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "")}_${Math.random().toString(36).slice(2, 6)}`;
const refresh = (modelId: string) => {
  revalidatePath(`/admin/models/${modelId}/builder`);
  revalidatePath("/garage", "layout");
};

export async function addCustomField(sectionId: string, input: FieldInput): Promise<Res> {
  const s = await sectionFor(sectionId);
  if (!s) return { error: "Not allowed" };
  const n = normalize(input, s.key as Area);
  if ("error" in n) return { error: n.error };
  const [{ top }] = await db.select({ top: max(templateFields.sortOrder) }).from(templateFields).where(eq(templateFields.sectionId, s.id));
  await db.insert(templateFields).values({
    sectionId: s.id,
    key: keyOf(n.label),
    label: n.label,
    unit: n.unit,
    type: n.type,
    options: n.options,
    side: n.side,
    scope: AREA_INFO[s.key as Area].scope,
    tier: "main",
    sortOrder: (top ?? -1) + 1,
  });
  refresh(s.modelId);
  return { ok: true };
}

export async function updateCustomField(fieldId: string, input: FieldInput): Promise<Res> {
  const hit = await fieldFor(fieldId);
  if (!hit) return { error: "Not allowed" };
  const n = normalize(input, hit.section.key as Area);
  if ("error" in n) return { error: n.error };
  await db
    .update(templateFields)
    .set({ label: n.label, unit: n.unit, type: n.type, options: n.options, side: n.side })
    .where(eq(templateFields.id, fieldId));
  refresh(hit.section.modelId);
  return { ok: true };
}

/** Removes the setting and every value saved for it (master and versions). */
export async function deleteCustomField(fieldId: string): Promise<Res> {
  const hit = await fieldFor(fieldId);
  if (!hit) return { error: "Not allowed" };
  await db.delete(setupValues).where(eq(setupValues.fieldId, fieldId));
  await db.delete(templateFields).where(eq(templateFields.id, fieldId));
  refresh(hit.section.modelId);
  return { ok: true };
}

/** Move a setting earlier/later within its area, or into another area. */
export async function moveCustomField(fieldId: string, dir: -1 | 1): Promise<Res> {
  const hit = await fieldFor(fieldId);
  if (!hit) return { error: "Not allowed" };
  const list = await db
    .select({ id: templateFields.id })
    .from(templateFields)
    .where(eq(templateFields.sectionId, hit.field.sectionId))
    .orderBy(templateFields.sortOrder, templateFields.label);
  const i = list.findIndex((f) => f.id === fieldId);
  const j = i + dir;
  if (j < 0 || j >= list.length) return { ok: true };
  [list[i], list[j]] = [list[j], list[i]];
  await Promise.all(list.map((f, k) => db.update(templateFields).set({ sortOrder: k }).where(and(eq(templateFields.id, f.id)))));
  refresh(hit.section.modelId);
  return { ok: true };
}
