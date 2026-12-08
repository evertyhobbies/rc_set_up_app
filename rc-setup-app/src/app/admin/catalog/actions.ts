"use server";

import { sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { canEditRow, isKind, KINDS, type Kind } from "@/lib/catalog";
import { currentUser } from "@/lib/currentUser";
import { isUuid, rows } from "@/lib/rows";

type Result = { ok?: boolean; error?: string };
const raw = (s: string) => sql.raw(s);
const clean = (s: string, max = 60) => s.replace(/\s+/g, " ").trim().slice(0, max);

function refresh() {
  revalidatePath("/admin/catalog");
  revalidatePath("/admin");
}

async function visibleDupe(kind: Kind, name: string, userId: string, exceptId?: string) {
  const k = KINDS[kind];
  const [d] = await rows<{ id: string }>(sql`
    SELECT id FROM ${raw(k.table)}
     WHERE lower(${raw(k.col)}) = lower(${name}) AND (owner_id IS NULL OR owner_id = ${userId})
       ${exceptId ? sql`AND id <> ${exceptId}` : sql``}`);
  return !!d;
}

async function loadRow(kind: Kind, id: string) {
  const k = KINDS[kind];
  const [r] = await rows<{ id: string; name: string; owner_id: string | null }>(sql`
    SELECT id, ${raw(k.col)} AS name, owner_id FROM ${raw(k.table)} WHERE id = ${id}`);
  return r ?? null;
}

/** Add to a list. The admin's additions join the system list; a racer's stay private. */
export async function addCatalogItem(kind: string, name: string, website?: string): Promise<Result> {
  if (!isKind(kind)) return { error: "Unknown list" };
  const me = await currentUser();
  const n = clean(name);
  if (!n) return { error: `Enter the ${KINDS[kind].one}` };
  if (await visibleDupe(kind, n, me.id)) return { error: `${n} is already in the list` };
  const k = KINDS[kind];
  const owner = me.role === "admin" ? null : me.id;
  const [{ next }] = await rows<{ next: number }>(sql`
    SELECT coalesce(max(sort_order), 0) + 10 AS next FROM ${raw(k.table)} WHERE owner_id IS NOT DISTINCT FROM ${owner}`);
  if (kind === "manufacturers") {
    await rows(sql`INSERT INTO manufacturers (name, owner_id, sort_order, website) VALUES (${n}, ${owner}, ${next}, ${cleanUrl(website)})`);
  } else {
    await rows(sql`INSERT INTO ${raw(k.table)} (${raw(k.col)}, owner_id, sort_order) VALUES (${n}, ${owner}, ${next})`);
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
export async function renameCatalogItem(kind: string, id: string, name: string): Promise<Result> {
  if (!isKind(kind) || !isUuid(id)) return { error: "Unknown entry" };
  const me = await currentUser();
  const row = await loadRow(kind, id);
  if (!row || !canEditRow(me, row.owner_id)) return { error: "You can't change this one" };
  const n = clean(name);
  if (!n) return { error: "Enter a name" };
  if (n === row.name) return { ok: true };
  if (await visibleDupe(kind, n, me.id, id)) return { error: `${n} is already in the list` };
  const k = KINDS[kind];
  await rows(sql`UPDATE ${raw(k.table)} SET ${raw(k.col)} = ${n} WHERE id = ${id}`);
  await rows(sql`
    UPDATE car_models SET ${raw(k.modelCol)} = ${n}
     WHERE ${raw(k.modelCol)} = ${row.name}
       ${row.owner_id === null ? sql`` : sql`AND owner_id = ${me.id}`}`);
  refresh();
  revalidatePath("/models");
  return { ok: true };
}

export async function setManufacturerWebsite(id: string, website: string): Promise<Result> {
  if (!isUuid(id)) return { error: "Unknown manufacturer" };
  const me = await currentUser();
  const row = await loadRow("manufacturers", id);
  if (!row || !canEditRow(me, row.owner_id)) return { error: "You can't change this one" };
  if (website.trim() && !cleanUrl(website)) return { error: "That doesn't look like a web address" };
  await rows(sql`UPDATE manufacturers SET website = ${cleanUrl(website)} WHERE id = ${id}`);
  refresh();
  return { ok: true };
}

/** Move an entry up or down within its own list (system or your additions). */
export async function moveCatalogItem(kind: string, id: string, dir: -1 | 1): Promise<Result> {
  if (!isKind(kind) || !isUuid(id)) return { error: "Unknown entry" };
  const me = await currentUser();
  const row = await loadRow(kind, id);
  if (!row || !canEditRow(me, row.owner_id)) return { error: "You can't change this one" };
  const k = KINDS[kind];
  const list = await rows<{ id: string }>(sql`
    SELECT id FROM ${raw(k.table)} WHERE owner_id IS NOT DISTINCT FROM ${row.owner_id}
     ORDER BY sort_order, lower(${raw(k.col)})`);
  const i = list.findIndex((x) => x.id === id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= list.length) return { ok: true };
  [list[i], list[j]] = [list[j], list[i]];
  for (let n = 0; n < list.length; n++) await rows(sql`UPDATE ${raw(k.table)} SET sort_order = ${(n + 1) * 10} WHERE id = ${list[n].id}`);
  refresh();
  return { ok: true };
}

/** Delete an entry no model uses. */
export async function deleteCatalogItem(kind: string, id: string): Promise<Result> {
  if (!isKind(kind) || !isUuid(id)) return { error: "Unknown entry" };
  const me = await currentUser();
  const row = await loadRow(kind, id);
  if (!row || !canEditRow(me, row.owner_id)) return { error: "You can't change this one" };
  const k = KINDS[kind];
  const [{ n }] = await rows<{ n: number }>(sql`
    SELECT count(*)::int AS n FROM car_models WHERE ${raw(k.modelCol)} = ${row.name}
       ${row.owner_id === null ? sql`` : sql`AND owner_id = ${me.id}`}`);
  if (n > 0) return { error: `${row.name} is used by ${n} model year${n === 1 ? "" : "s"}; change those first` };
  await rows(sql`DELETE FROM ${raw(k.table)} WHERE id = ${id}`);
  refresh();
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Models & years

const yearName = (model: string, year: number) => `${model} '${String(year).slice(-2)}`;
const okYear = (y: number) => Number.isInteger(y) && y >= 1970 && y <= 2100;

async function listed(kind: Kind, name: string, userId: string) {
  const k = KINDS[kind];
  const [r] = await rows<{ id: string }>(sql`
    SELECT id FROM ${raw(k.table)} WHERE ${raw(k.col)} = ${name} AND (owner_id IS NULL OR owner_id = ${userId})`);
  return !!r;
}

/** Add a model (its first year). */
export async function addModel(input: { manufacturer: string; model: string; type: string; scale: string; year: number }): Promise<Result> {
  const me = await currentUser();
  const model = clean(input.model, 40);
  if (!model) return { error: "Enter the model name" };
  if (!okYear(input.year)) return { error: "Enter a 4-digit year" };
  if (!(await listed("manufacturers", input.manufacturer, me.id))) return { error: "Pick a manufacturer" };
  if (!(await listed("types", input.type, me.id))) return { error: "Pick a car type" };
  if (!(await listed("scales", input.scale, me.id))) return { error: "Pick a scale" };
  const [dupe] = await rows<{ id: string }>(sql`
    SELECT id FROM car_models WHERE manufacturer = ${input.manufacturer} AND lower(model_name) = lower(${model})
       AND year = ${input.year} AND (owner_id IS NULL OR owner_id = ${me.id})`);
  if (dupe) return { error: `${input.manufacturer} ${model} ${input.year} is already in the catalog` };
  await rows(sql`
    INSERT INTO car_models (manufacturer, name, car_class, model_name, year, scale, owner_id)
    VALUES (${input.manufacturer}, ${yearName(model, input.year)}, ${input.type}, ${model}, ${input.year}, ${input.scale},
            ${me.role === "admin" ? null : me.id})`);
  refresh();
  revalidatePath("/models");
  return { ok: true };
}

/** Add another year to a model, copying its settings (type, scale, constants, download page) from the newest year. */
export async function addModelYear(fromId: string, year: number): Promise<Result> {
  if (!isUuid(fromId)) return { error: "Unknown model" };
  if (!okYear(year)) return { error: "Enter a 4-digit year" };
  const me = await currentUser();
  const [src] = await rows<{ manufacturer: string; model_name: string | null; name: string; car_class: string; scale: string | null; owner_id: string | null }>(sql`
    SELECT manufacturer, model_name, name, car_class, scale, owner_id FROM car_models WHERE id = ${fromId}`);
  if (!src || !canEditRow(me, src.owner_id)) return { error: "You can't change this model" };
  const model = src.model_name ?? src.name;
  const [dupe] = await rows<{ id: string }>(sql`
    SELECT id FROM car_models WHERE manufacturer = ${src.manufacturer} AND coalesce(model_name, name) = ${model}
       AND year = ${year} AND owner_id IS NOT DISTINCT FROM ${src.owner_id}`);
  if (dupe) return { error: `${year} is already there` };
  await rows(sql`
    INSERT INTO car_models (manufacturer, name, car_class, constants, model_name, year, scale, owner_id, downloads_url)
    SELECT manufacturer, ${yearName(model, year)}, car_class, constants, ${model}, ${year}, scale, owner_id, NULL
      FROM car_models WHERE id = ${fromId}`);
  refresh();
  revalidatePath("/models");
  return { ok: true };
}

/** Rename a model or change its type/scale, across all of its years. */
export async function updateModel(anyYearId: string, patch: { model: string; type: string; scale: string }): Promise<Result> {
  if (!isUuid(anyYearId)) return { error: "Unknown model" };
  const me = await currentUser();
  const [src] = await rows<{ manufacturer: string; model_name: string | null; name: string; car_class: string; scale: string | null; owner_id: string | null }>(sql`
    SELECT manufacturer, model_name, name, car_class, scale, owner_id FROM car_models WHERE id = ${anyYearId}`);
  if (!src || !canEditRow(me, src.owner_id)) return { error: "You can't change this model" };
  const model = clean(patch.model, 40);
  if (!model) return { error: "Enter the model name" };
  if (!(await listed("types", patch.type, me.id))) return { error: "Pick a car type" };
  if (!(await listed("scales", patch.scale, me.id))) return { error: "Pick a scale" };
  const old = src.model_name ?? src.name;
  await rows(sql`
    UPDATE car_models
       SET model_name = ${model},
           name = ${model} || CASE WHEN year IS NULL THEN '' ELSE ' ''' || right(year::text, 2) END,
           car_class = ${patch.type}, scale = ${patch.scale}
     WHERE manufacturer = ${src.manufacturer} AND coalesce(model_name, name) = ${old}
       AND car_class = ${src.car_class} AND scale IS NOT DISTINCT FROM ${src.scale}
       AND owner_id IS NOT DISTINCT FROM ${src.owner_id}`);
  refresh();
  revalidatePath("/models");
  return { ok: true };
}

/** Delete a model year that nothing uses yet (no setups, no setup sheet, no files). */
export async function deleteModelYear(id: string): Promise<Result> {
  if (!isUuid(id)) return { error: "Unknown model" };
  const me = await currentUser();
  const [m] = await rows<{ owner_id: string | null; setups: number; sheets: number; files: number; cars: number }>(sql`
    SELECT m.owner_id,
           (SELECT count(*)::int FROM setups s WHERE s.car_model_id = m.id) AS setups,
           (SELECT count(*)::int FROM setup_templates t WHERE t.car_model_id = m.id AND t.sheet_name IS NOT NULL) AS sheets,
           (SELECT count(*)::int FROM model_files f WHERE f.car_model_id = m.id) AS files,
           (SELECT count(*)::int FROM cars c JOIN setup_templates t ON t.id = c.template_id WHERE t.car_model_id = m.id) AS cars
      FROM car_models m WHERE m.id = ${id}`);
  if (!m || !canEditRow(me, m.owner_id)) return { error: "You can't change this model" };
  if (m.setups || m.cars) return { error: "Racers have setups on this year, so it stays" };
  if (m.sheets) return { error: "This year has a setup sheet; remove it in the model's admin page first" };
  if (m.files) return { error: "This year has files; remove them first" };
  await rows(sql`DELETE FROM template_fields WHERE section_id IN (
                   SELECT s.id FROM template_sections s JOIN setup_templates t ON t.id = s.template_id WHERE t.car_model_id = ${id})`);
  await rows(sql`DELETE FROM template_sections WHERE template_id IN (SELECT id FROM setup_templates WHERE car_model_id = ${id})`);
  await rows(sql`DELETE FROM setup_templates WHERE car_model_id = ${id}`);
  await rows(sql`DELETE FROM car_models WHERE id = ${id}`);
  refresh();
  revalidatePath("/models");
  return { ok: true };
}
