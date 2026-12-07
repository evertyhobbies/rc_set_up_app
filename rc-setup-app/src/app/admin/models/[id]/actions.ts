"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { carModels, summarySlots } from "@/db/schema";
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
