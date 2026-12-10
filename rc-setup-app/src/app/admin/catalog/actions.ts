"use server";

import { sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { canEditRow, isKind, KINDS, type Kind } from "@/lib/catalog";
import { currentUser } from "@/lib/currentUser";
import { isUuid, rows } from "@/lib/rows";

type Result = { ok?: boolean; error?: string };
const raw = (s: string) => sql.raw(s);
const clean = (s: string, max = 60) =>
  s.replace(/\s+/g, " ").trim().slice(0, max);

function refresh() {
  revalidatePath("/admin/catalog");
  revalidatePath("/admin");
}

async function visibleDupe(
  kind: Kind,
  name: string,
  userId: string,
  exceptId?: string,
) {
  const k = KINDS[kind];
  const [d] = await rows<{ id: string }>(sql`
    SELECT id FROM ${raw(k.table)}
     WHERE lower(${raw(k.col)}) = lower(${name}) AND (owner_id IS NULL OR owner_id = ${userId})
       ${exceptId ? sql`AND id <> ${exceptId}` : sql``}`);
  return !!d;
}

async function loadRow(kind: Kind, id: string) {
  const k = KINDS[kind];
  const [r] = await rows<{
    id: string;
    name: string;
    owner_id: string | null;
  }>(sql`
    SELECT id, ${raw(k.col)} AS name, owner_id FROM ${raw(k.table)} WHERE id = ${id}`);
  return r ?? null;
}

/** Add to a list. The admin's additions join the system list; a racer's stay private. */
export async function addCatalogItem(
  kind: string,
  name: string,
  website?: string,
): Promise<Result> {
  if (!isKind(kind)) return { error: "Unknown list" };
  const me = await currentUser();
  const n = clean(name);
  if (!n) return { error: `Enter the ${KINDS[kind].one}` };
  if (await visibleDupe(kind, n, me.id))
    return { error: `${n} is already in the list` };
  const k = KINDS[kind];
  const owner = me.role === "admin" ? null : me.id;
  const [{ next }] = await rows<{ next: number }>(sql`
    SELECT coalesce(max(sort_order), 0) + 10 AS next FROM ${raw(k.table)} WHERE owner_id IS NOT DISTINCT FROM ${owner}`);
  if (kind === "manufacturers") {
    await rows(
      sql`INSERT INTO manufacturers (name, owner_id, sort_order, website) VALUES (${n}, ${owner}, ${next}, ${cleanUrl(website)})`,
    );
  } else {
    await rows(
      sql`INSERT INTO ${raw(k.table)} (${raw(k.col)}, owner_id, sort_order) VALUES (${n}, ${owner}, ${next})`,
    );
  }
  refresh();
  return { ok: true };
}

function cleanUrl(u?: string | null) {
  const s = (u ?? "").trim();
  if (!s) return null;
  const withScheme = /^https?:\/\//i.test(s) ? s : `https://${s}`;
  try {
    return new URL(withScheme).toString().slice(0, 300);
  } catch {
    return null;
  }
}

/** Rename, and update the models that use the old name (all of them for a system entry; your own for a private one). */
export async function renameCatalogItem(
  kind: string,
  id: string,
  name: string,
): Promise<Result> {
  if (!isKind(kind) || !isUuid(id)) return { error: "Unknown entry" };
  const me = await currentUser();
  const row = await loadRow(kind, id);
  if (!row || !canEditRow(me, row.owner_id))
    return { error: "You can't change this one" };
  const n = clean(name);
  if (!n) return { error: "Enter a name" };
  if (n === row.name) return { ok: true };
  if (await visibleDupe(kind, n, me.id, id))
    return { error: `${n} is already in the list` };
  const k = KINDS[kind];
  await rows(
    sql`UPDATE ${raw(k.table)} SET ${raw(k.col)} = ${n} WHERE id = ${id}`,
  );
  await rows(sql`
    UPDATE car_models SET ${raw(k.modelCol)} = ${n}
     WHERE ${raw(k.modelCol)} = ${row.name}
       ${row.owner_id === null ? sql`` : sql`AND owner_id = ${me.id}`}`);
  refresh();
  revalidatePath("/models");
  return { ok: true };
}

export async function setManufacturerWebsite(
  id: string,
  website: string,
): Promise<Result> {
  if (!isUuid(id)) return { error: "Unknown manufacturer" };
  const me = await currentUser();
  const row = await loadRow("manufacturers", id);
  if (!row || !canEditRow(me, row.owner_id))
    return { error: "You can't change this one" };
  if (website.trim() && !cleanUrl(website))
    return { error: "That doesn't look like a web address" };
  await rows(
    sql`UPDATE manufacturers SET website = ${cleanUrl(website)} WHERE id = ${id}`,
  );
  refresh();
  return { ok: true };
}

/** Move an entry up or down within its own list (system or your additions). */
export async function moveCatalogItem(
  kind: string,
  id: string,
  dir: -1 | 1,
): Promise<Result> {
  if (!isKind(kind) || !isUuid(id)) return { error: "Unknown entry" };
  const me = await currentUser();
  const row = await loadRow(kind, id);
  if (!row || !canEditRow(me, row.owner_id))
    return { error: "You can't change this one" };
  const k = KINDS[kind];
  const list = await rows<{ id: string }>(sql`
    SELECT id FROM ${raw(k.table)} WHERE owner_id IS NOT DISTINCT FROM ${row.owner_id}
     ORDER BY sort_order, lower(${raw(k.col)})`);
  const i = list.findIndex((x) => x.id === id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= list.length) return { ok: true };
  [list[i], list[j]] = [list[j], list[i]];
  for (let n = 0; n < list.length; n++)
    await rows(
      sql`UPDATE ${raw(k.table)} SET sort_order = ${(n + 1) * 10} WHERE id = ${list[n].id}`,
    );
  refresh();
  return { ok: true };
}

/** Delete an entry no model uses. */
export async function deleteCatalogItem(
  kind: string,
  id: string,
): Promise<Result> {
  if (!isKind(kind) || !isUuid(id)) return { error: "Unknown entry" };
  const me = await currentUser();
  const row = await loadRow(kind, id);
  if (!row || !canEditRow(me, row.owner_id))
    return { error: "You can't change this one" };
  const k = KINDS[kind];
  const [{ n }] = await rows<{ n: number }>(sql`
    SELECT count(*)::int AS n FROM car_models WHERE ${raw(k.modelCol)} = ${row.name}
       ${row.owner_id === null ? sql`` : sql`AND owner_id = ${me.id}`}`);
  if (n > 0)
    return {
      error: `${row.name} is used by ${n} model${n === 1 ? "" : "s"}; change those first`,
    };
  await rows(sql`DELETE FROM ${raw(k.table)} WHERE id = ${id}`);
  refresh();
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Models

async function listed(kind: Kind, name: string, userId: string) {
  const k = KINDS[kind];
  const [r] = await rows<{ id: string }>(sql`
    SELECT id FROM ${raw(k.table)} WHERE ${raw(k.col)} = ${name} AND (owner_id IS NULL OR owner_id = ${userId})`);
  return !!r;
}

/** A catalog model: its full name ("X4 '26"), type and scale. */
type ModelInput = {
  manufacturer: string;
  model: string;
  type: string;
  scale: string;
  downloadsUrl?: string;
};

const okUrl = (u: string) => !u || /^https?:\/\/\S+\.\S+/.test(u);

/** Add a model, e.g. Xray X4 '26. */
export async function addModel(input: ModelInput): Promise<Result> {
  const me = await currentUser();
  const model = clean(input.model, 40);
  if (!model) return { error: "Enter the model name, e.g. X4 '26" };
  if (!(await listed("manufacturers", input.manufacturer, me.id)))
    return { error: "Pick a manufacturer" };
  if (!(await listed("types", input.type, me.id)))
    return { error: "Pick a car type" };
  if (!(await listed("scales", input.scale, me.id)))
    return { error: "Pick a scale" };
  const url = clean(input.downloadsUrl ?? "", 300);
  if (!okUrl(url))
    return { error: "The downloads link should start with https://" };
  const [dupe] = await rows<{ id: string }>(sql`
    SELECT id FROM car_models WHERE manufacturer = ${input.manufacturer} AND lower(name) = lower(${model})
       AND (owner_id IS NULL OR owner_id = ${me.id})`);
  if (dupe)
    return {
      error: `${input.manufacturer} ${model} is already in the catalog`,
    };
  await rows(sql`
    INSERT INTO car_models (manufacturer, name, car_class, model_name, scale, owner_id, downloads_url)
    VALUES (${input.manufacturer}, ${model}, ${input.type}, ${model}, ${input.scale}, ${me.role === "admin" ? null : me.id}, ${url || null})`);
  refresh();
  return { ok: true };
}

/** Rename a model, move it to another manufacturer, or change its type, scale or downloads page. */
export async function updateModel(
  id: string,
  input: ModelInput,
): Promise<Result> {
  if (!isUuid(id)) return { error: "Unknown model" };
  const me = await currentUser();
  const [src] = await rows<{ owner_id: string | null }>(
    sql`SELECT owner_id FROM car_models WHERE id = ${id}`,
  );
  if (!src || !canEditRow(me, src.owner_id))
    return { error: "You can't change this model" };
  const model = clean(input.model, 40);
  if (!model) return { error: "Enter the model name" };
  if (!(await listed("manufacturers", input.manufacturer, me.id)))
    return { error: "Pick a manufacturer" };
  if (!(await listed("types", input.type, me.id)))
    return { error: "Pick a car type" };
  if (!(await listed("scales", input.scale, me.id)))
    return { error: "Pick a scale" };
  const url = clean(input.downloadsUrl ?? "", 300);
  if (!okUrl(url))
    return { error: "The downloads link should start with https://" };
  const [dupe] = await rows<{ id: string }>(sql`
    SELECT id FROM car_models WHERE manufacturer = ${input.manufacturer} AND lower(name) = lower(${model})
       AND owner_id IS NOT DISTINCT FROM ${src.owner_id} AND id <> ${id}`);
  if (dupe)
    return {
      error: `${input.manufacturer} ${model} is already in the catalog`,
    };
  await rows(sql`
    UPDATE car_models SET manufacturer = ${input.manufacturer}, name = ${model}, model_name = ${model}, year = NULL,
           car_class = ${input.type}, scale = ${input.scale}, downloads_url = ${url || null}
     WHERE id = ${id}`);
  refresh();
  revalidatePath("/garage");
  return { ok: true };
}

/** Delete a model nothing uses yet (no garage cars, setups, setup sheet or files). */
export async function deleteModel(id: string): Promise<Result> {
  if (!isUuid(id)) return { error: "Unknown model" };
  const me = await currentUser();
  const [m] = await rows<{
    owner_id: string | null;
    cars: number;
    setups: number;
    sheets: number;
    files: number;
  }>(sql`
    SELECT m.owner_id,
           (SELECT count(*)::int FROM garage_cars g WHERE g.chassis_model_id = m.id) AS cars,
           (SELECT count(*)::int FROM setups s WHERE s.car_model_id = m.id)
             + (SELECT count(*)::int FROM cars c JOIN setup_templates t ON t.id = c.template_id WHERE t.car_model_id = m.id) AS setups,
           (SELECT count(*)::int FROM setup_templates t WHERE t.car_model_id = m.id AND t.sheet_name IS NOT NULL AND t.owner_id IS NULL) AS sheets,
           (SELECT count(*)::int FROM model_files f WHERE f.car_model_id = m.id) AS files
      FROM car_models m WHERE m.id = ${id}`);
  if (!m || !canEditRow(me, m.owner_id))
    return { error: "You can't change this model" };
  if (m.cars || m.setups)
    return { error: "Racers have cars or setups on this model, so it stays" };
  if (m.sheets)
    return {
      error:
        "This model has a setup sheet; remove it in the model's admin page first",
    };
  if (m.files) return { error: "This model has files; remove them first" };
  await rows(sql`DELETE FROM template_fields WHERE section_id IN (
                   SELECT s.id FROM template_sections s JOIN setup_templates t ON t.id = s.template_id WHERE t.car_model_id = ${id})`);
  await rows(
    sql`DELETE FROM template_sections WHERE template_id IN (SELECT id FROM setup_templates WHERE car_model_id = ${id})`,
  );
  await rows(sql`DELETE FROM setup_templates WHERE car_model_id = ${id}`);
  await rows(sql`DELETE FROM car_models WHERE id = ${id}`);
  refresh();
  return { ok: true };
}
