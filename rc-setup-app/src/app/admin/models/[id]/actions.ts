"use server";

import { and, eq, isNotNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { carModels, setupTemplates, sheetWidgets, summarySlots, templateFields, templateSections } from "@/db/schema";
import type { GearingConfig } from "@/lib/gearing";
import { BLOCK_KEYS, BLOCKS, parseBlocks, parseBlocksOff, type BlockKey } from "@/lib/summaryBlocks";
import { canEditModel, canEditTemplate } from "@/lib/currentUser";
import { ZONES, type Slot } from "@/lib/summarySlots";

/** Replace the summary layout for a template. */
export async function saveSlots(templateId: string, slots: Slot[], path: string) {
  if (!(await canEditTemplate(templateId))) return;
  const clean = slots
    .filter((s) => ZONES.includes(s.zone) && s.pdfField && s.label.trim())
    .map((s, i) => ({
      templateId,
      zone: s.zone,
      pdfField: s.pdfField,
      label: s.label.trim().slice(0, 40),
      unit: s.unit?.trim().slice(0, 10) || null,
      sortOrder: i,
    }));
  await db.delete(summarySlots).where(eq(summarySlots.templateId, templateId));
  if (clean.length) await db.insert(summarySlots).values(clean);
  revalidatePath(path);
}

/** Set (or clear) the manufacturer's download page for a model/year. */
export async function saveDownloadsUrl(carModelId: string, url: string, path: string) {
  if (!(await canEditModel(carModelId))) return { error: "Not allowed" };
  const trimmed = url.trim();
  if (trimmed && !/^https?:\/\/[^\s]+$/i.test(trimmed)) return { error: "Enter a full link starting with https://" };
  await db.update(carModels).set({ downloadsUrl: trimmed || null }).where(eq(carModels.id, carModelId));
  revalidatePath(path);
  return { ok: true };
}

/**
 * Gearing on the Summary. Pinion and spur use the sheet's own boxes when given (so the PDF and the Summary show
 * the same value); otherwise, and for the internal ratio, a Gearing field is made on the template.
 */
export async function saveGearing(
  templateId: string,
  input: { show: boolean; pinionBox: string; spurBox: string; internalBox: string; internalDefault: string },
  path: string,
): Promise<{ ok?: boolean; error?: string }> {
  if (!(await canEditTemplate(templateId))) return { error: "You can't change this sheet" };
  if (!input.show) {
    await db.update(setupTemplates).set({ gearing: null }).where(eq(setupTemplates.id, templateId));
    revalidatePath(path);
    revalidatePath("/garage", "layout");
    return { ok: true };
  }
  const d = input.internalDefault.trim() ? Number(input.internalDefault.replace(",", ".")) : null;
  if (d !== null && !(Number.isFinite(d) && d > 0 && d < 20)) return { error: "Internal ratio should be a number like 1.9" };


  // The sheet box's field, if one was picked
  const boxField = async (box: string) => {
    if (!box) return null;
    const [w] = await db
      .select({ fieldId: sheetWidgets.fieldId })
      .from(sheetWidgets)
      .where(and(eq(sheetWidgets.templateId, templateId), eq(sheetWidgets.pdfField, box), isNotNull(sheetWidgets.fieldId)))
      .limit(1);
    return w?.fieldId ?? null;
  };
  // Or a field in the template's Gearing section
  let sectionId: string | null = null;
  const ownField = async (key: string, label: string, unit: string | null, sortOrder: number) => {
    if (!sectionId) {
      const [s] = await db
        .select({ id: templateSections.id })
        .from(templateSections)
        .where(and(eq(templateSections.templateId, templateId), eq(templateSections.key, "gearing")));
      sectionId =
        s?.id ??
        (await db.insert(templateSections).values({ templateId, key: "gearing", label: "Gearing", sortOrder: 90, source: "gearing" }).returning())[0].id;
    }
    const [f] = await db
      .select({ id: templateFields.id })
      .from(templateFields)
      .where(and(eq(templateFields.sectionId, sectionId), eq(templateFields.key, key)));
    if (f) return f.id;
    const [n] = await db.insert(templateFields).values({ sectionId, key, label, unit, type: "number", scope: "car", sortOrder }).returning();
    return n.id;
  };

  const gearing: GearingConfig = {
    pinion: (await boxField(input.pinionBox)) ?? (await ownField("pinion", "Pinion", "T", 1)),
    spur: (await boxField(input.spurBox)) ?? (await ownField("spur", "Spur", "T", 2)),
    internal: (await boxField(input.internalBox)) ?? (await ownField("internal_ratio", "Internal ratio", null, 3)),
    internalDefault: d,
  };
  await db.update(setupTemplates).set({ gearing }).where(eq(setupTemplates.id, templateId));
  revalidatePath(path);
  revalidatePath("/garage", "layout");
  return { ok: true };
}

/**
 * Electronics, Tires or Body on the Summary. Each value uses the sheet's own box when one is picked, otherwise a
 * field in a section of the block's name on the template.
 */
export async function saveSummaryBlock(
  templateId: string,
  block: BlockKey,
  input: { show: boolean; boxes: Record<string, string>; off?: string[] },
  path: string,
): Promise<{ ok?: boolean; error?: string }> {
  if (!(await canEditTemplate(templateId)) || !BLOCKS[block]) return { error: "You can't change this sheet" };
  const [t] = await db.select({ blocks: setupTemplates.blocks }).from(setupTemplates).where(eq(setupTemplates.id, templateId));
  const all = parseBlocks(t?.blocks);
  const off = parseBlocksOff(t?.blocks);
  if (!input.show) {
    delete all[block];
    delete off[block];
  }
  else {
    const def = BLOCKS[block];
    const [s] = await db
      .select({ id: templateSections.id })
      .from(templateSections)
      .where(and(eq(templateSections.templateId, templateId), eq(templateSections.key, block)));
    let sectionId = s?.id ?? null;
    const ids: Record<string, string> = {};
    for (const [i, f] of def.fields.entries()) {
      const box = input.boxes[f.key];
      if (box) {
        const [w] = await db
          .select({ fieldId: sheetWidgets.fieldId })
          .from(sheetWidgets)
          .where(and(eq(sheetWidgets.templateId, templateId), eq(sheetWidgets.pdfField, box), isNotNull(sheetWidgets.fieldId)))
          .limit(1);
        if (w?.fieldId) {
          ids[f.key] = w.fieldId;
          continue;
        }
      }
      sectionId ??= (
        await db
          .insert(templateSections)
          .values({ templateId, key: block, label: def.label, sortOrder: 91 + BLOCK_KEYS.indexOf(block), source: "summary" })
          .returning()
      )[0].id;
      const [existing] = await db
        .select({ id: templateFields.id })
        .from(templateFields)
        .where(and(eq(templateFields.sectionId, sectionId), eq(templateFields.key, f.key)));
      ids[f.key] =
        existing?.id ??
        (
          await db
            .insert(templateFields)
            .values({ sectionId, key: f.key, label: f.label, unit: f.unit, type: f.kind === "number" ? "number" : "text", scope: "car", sortOrder: i })
            .returning()
        )[0].id;
    }
    all[block] = ids;
    const hidden = (input.off ?? []).filter((k) => BLOCKS[block].fields.some((f) => f.key === k));
    if (hidden.length >= BLOCKS[block].fields.length) return { error: "Keep at least one value on, or untick the whole block" };
    off[block] = hidden;
  }
  await db.update(setupTemplates).set({ blocks: { ...all, _off: off } }).where(eq(setupTemplates.id, templateId));
  revalidatePath(path);
  revalidatePath("/garage", "layout");
  return { ok: true };
}
