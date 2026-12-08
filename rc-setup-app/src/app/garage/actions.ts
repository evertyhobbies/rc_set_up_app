"use server";

import { sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { carNicknames } from "@/db/schema";
import { updateModel } from "@/app/admin/catalog/actions";
import { canEditModel, currentUserId } from "@/lib/currentUser";
import { isUuid, rows } from "@/lib/rows";

type Res = { ok?: boolean; error?: string };
const clean = (s: unknown, n: number) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, n);

function refresh() {
  revalidatePath("/garage");
  revalidatePath("/", "layout");
}

/** Your own name and notes for a car (only you see them). */
export async function saveCarNickname(carModelId: string, input: { nickname: string; notes: string }): Promise<Res> {
  if (!isUuid(carModelId)) return { error: "Unknown car" };
  const userId = await currentUserId();
  const nickname = clean(input.nickname, 40) || null;
  const notes = String(input.notes ?? "").trim().slice(0, 1000) || null;
  await db
    .insert(carNicknames)
    .values({ userId, carModelId, nickname, notes })
    .onConflictDoUpdate({ target: [carNicknames.userId, carNicknames.carModelId], set: { nickname, notes, updatedAt: new Date() } });
  refresh();
  return { ok: true };
}

/**
 * The catalog model's details. Name, type and scale apply to every year of the model; the year and the
 * downloads page apply to this one. Only for models you can edit (yours, or any as admin).
 */
export async function saveModelDetails(
  carModelId: string,
  input: { model: string; type: string; scale: string; year: number | null; downloadsUrl: string },
): Promise<Res> {
  if (!isUuid(carModelId) || !(await canEditModel(carModelId))) return { error: "You can't change this model" };
  const url = clean(input.downloadsUrl, 300);
  if (url && !/^https?:\/\/\S+\.\S+/.test(url)) return { error: "The downloads link should start with https://" };
  const r = await updateModel(carModelId, { model: input.model, type: input.type, scale: input.scale });
  if (r.error) return r;

  const [m] = await rows<{ manufacturer: string; model_name: string | null; name: string; year: number | null; owner_id: string | null }>(sql`
    SELECT manufacturer, model_name, name, year, owner_id FROM car_models WHERE id = ${carModelId}`);
  const year = input.year === null ? null : Math.round(Number(input.year));
  if (year !== m.year) {
    if (year !== null && !(Number.isInteger(year) && year >= 1970 && year <= 2100)) return { error: "Enter a 4-digit year" };
    const model = m.model_name ?? m.name;
    if (year !== null) {
      const [dupe] = await rows<{ id: string }>(sql`
        SELECT id FROM car_models WHERE manufacturer = ${m.manufacturer} AND coalesce(model_name, name) = ${model}
           AND year = ${year} AND owner_id IS NOT DISTINCT FROM ${m.owner_id} AND id <> ${carModelId}`);
      if (dupe) return { error: `${m.manufacturer} ${model} ${year} already exists` };
    }
    await rows(sql`
      UPDATE car_models SET year = ${year}, name = ${year === null ? model : `${model} '${String(year).slice(-2)}`}
       WHERE id = ${carModelId}`);
  }

  await rows(sql`UPDATE car_models SET downloads_url = ${url || null} WHERE id = ${carModelId}`);
  refresh();
  revalidatePath(`/models/${carModelId}`);
  return { ok: true };
}
