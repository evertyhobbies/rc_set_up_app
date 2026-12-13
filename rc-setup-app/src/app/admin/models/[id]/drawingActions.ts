"use server";

import { sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { canEditModel } from "@/lib/currentUser";
import { isUuid, rows } from "@/lib/rows";

/** Pick a library drawing for a chassis's Summary (null = its family's, else the standard chassis). */
export async function setModelDrawing(carModelId: string, drawingId: string | null) {
  if (!isUuid(carModelId) || !(await canEditModel(carModelId))) return { error: "You can't change this chassis" };
  if (drawingId) {
    if (!isUuid(drawingId)) return { error: "Unknown drawing" };
    const [d] = await rows<{ id: string }>(sql`SELECT id FROM summary_drawings WHERE id = ${drawingId}`);
    if (!d) return { error: "That drawing was deleted" };
  }
  await rows(sql`UPDATE car_models SET drawing_id = ${drawingId ?? null} WHERE id = ${carModelId}`);
  revalidatePath(`/admin/models/${carModelId}`);
  revalidatePath("/garage", "layout");
  return { ok: true };
}
