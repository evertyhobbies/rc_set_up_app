"use server";

import { sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { currentUser } from "@/lib/currentUser";
import { KINDS, type Kind } from "@/lib/catalog";
import { rows, isUuid } from "@/lib/rows";

const raw = (s: string) => sql.raw(s);

type Res = { ok?: boolean; error?: string };
type ChassisRow = { id: string; manufacturer: string; name: string; owner_id: string | null; submitted_at: Date | null };

function refresh() {
  revalidatePath("/admin/catalog");
  revalidatePath("/admin/chassis-requests");
  revalidatePath("/admin");
  revalidatePath("/files");
  revalidatePath("/garage", "layout");
}

const one = async (id: string) =>
  isUuid(id)
    ? (
        await rows<ChassisRow>(
          sql`SELECT id, manufacturer, name, owner_id, submitted_at FROM car_models WHERE id = ${id}`,
        )
      )[0]
    : undefined;

const sharedTwin = async (manufacturer: string, name: string, notId: string) =>
  (
    await rows<{ manufacturer: string; name: string }>(sql`
      SELECT manufacturer, name FROM car_models
       WHERE owner_id IS NULL AND lower(manufacturer) = lower(${manufacturer}) AND lower(name) = lower(${name}) AND id <> ${notId}`)
  )[0];

// ---------------------------------------------------------------------------------------------- racers

/** Suggest your own chassis (with its setup sheet and the documents you pick at review) for the shared catalog. */
export async function requestChassis(id: string): Promise<Res> {
  const me = await currentUser();
  const m = await one(id);
  if (!m || m.owner_id !== me.id) return { error: "Only your own chassis can be suggested" };
  const twin = await sharedTwin(m.manufacturer, m.name, m.id);
  if (twin) return { error: `${twin.manufacturer} ${twin.name} is already in the shared catalog. Build your cars on that one.` };
  await rows(sql`UPDATE car_models SET submitted_at = now(), review_note = NULL WHERE id = ${id}`);
  refresh();
  return { ok: true };
}

export async function withdrawChassisRequest(id: string): Promise<Res> {
  const me = await currentUser();
  const m = await one(id);
  if (!m || m.owner_id !== me.id) return { error: "Unknown chassis" };
  await rows(sql`UPDATE car_models SET submitted_at = NULL WHERE id = ${id}`);
  refresh();
  return { ok: true };
}

// ---------------------------------------------------------------------------------------------- admin

/**
 * A manufacturer / car type / scale in the shared lists: the shared spelling if there is one, otherwise the racer's
 * own entry moves to the shared list, otherwise a new shared entry.
 */
async function sharedLookup(kind: Kind, value: string, racer: string): Promise<string> {
  const k = KINDS[kind];
  const [shared] = await rows<{ v: string }>(sql`
    SELECT ${raw(k.col)} AS v FROM ${raw(k.table)} WHERE owner_id IS NULL AND lower(${raw(k.col)}) = lower(${value})`);
  if (shared) return shared.v;
  const next = sql`(SELECT coalesce(max(sort_order), 0) + 10 FROM ${raw(k.table)} WHERE owner_id IS NULL)`;
  const [moved] = await rows<{ v: string }>(sql`
    UPDATE ${raw(k.table)} SET owner_id = NULL, sort_order = ${next}
     WHERE id = (SELECT id FROM ${raw(k.table)} WHERE owner_id = ${racer} AND lower(${raw(k.col)}) = lower(${value}) LIMIT 1)
     RETURNING ${raw(k.col)} AS v`);
  if (moved) return moved.v;
  await rows(sql`INSERT INTO ${raw(k.table)} (${raw(k.col)}, owner_id, sort_order) VALUES (${value}, NULL, ${next})`);
  return value;
}

export type ChassisApproval = {
  manufacturer: string;
  model: string; // "X4 '26"
  type: string;
  scale: string;
  downloadsUrl: string;
  keepFileIds: string[]; // the racer's documents that go with it; the rest stay theirs only
};

/**
 * Approve a racer's chassis for everyone, with the admin's edits. Its setup sheet becomes the chassis's sheet; the
 * documents the admin kept become everyone's, the others stay the racer's own. The racer's cars stay on it.
 */
export async function approveChassisRequest(id: string, input: ChassisApproval): Promise<Res> {
  const me = await currentUser();
  if (me.role !== "admin") return { error: "Admins only" };
  const m = await one(id);
  if (!m || m.owner_id === null || !m.submitted_at) return { error: "That request is no longer waiting" };
  const racer = m.owner_id;
  const tidy = (s: string, n: number) => String(s ?? "").trim().replace(/\s+/g, " ").slice(0, n);
  const model = tidy(input.model, 40);
  const manufacturer = tidy(input.manufacturer, 60);
  const type = tidy(input.type, 40);
  const scale = tidy(input.scale, 20);
  const url = tidy(input.downloadsUrl, 300);
  if (!model || !manufacturer || !type || !scale) return { error: "Fill in the manufacturer, model, type and scale" };
  if (url && !/^https?:\/\/\S+\.\S+/.test(url)) return { error: "The downloads link should start with https://" };
  const twin = await sharedTwin(manufacturer, model, id);
  if (twin) return { error: `${twin.manufacturer} ${twin.name} is already in the shared catalog. Decline this one and tell the racer to use it.` };

  const mf = await sharedLookup("manufacturers", manufacturer, racer);
  const ty = await sharedLookup("types", type, racer);
  const sc = await sharedLookup("scales", scale, racer);
  await rows(sql`
    UPDATE car_models
       SET manufacturer = ${mf}, name = ${model}, model_name = ${model}, year = NULL, car_class = ${ty}, scale = ${sc},
           downloads_url = ${url || null}, owner_id = NULL, submitted_at = NULL, review_note = NULL
     WHERE id = ${id}`);
  // The racer's documents on it: kept ones become everyone's; the rest stay theirs only
  const keep = (input.keepFileIds ?? []).filter(isUuid);
  await rows(sql`
    UPDATE model_files SET status = 'private', submitted_by = ${racer}
     WHERE car_model_id = ${id}
       ${keep.length ? sql`AND id NOT IN (${sql.join(keep.map((k) => sql`${k}::uuid`), sql`, `)})` : sql``}`);
  if (keep.length)
    await rows(sql`
      UPDATE model_files SET status = 'approved', review_note = NULL
       WHERE car_model_id = ${id} AND id IN (${sql.join(keep.map((k) => sql`${k}::uuid`), sql`, `)})`);
  refresh();
  return { ok: true };
}

/** Decline: it stays the racer's own chassis, with the admin's note beside it. */
export async function declineChassisRequest(id: string, note: string): Promise<Res> {
  const me = await currentUser();
  if (me.role !== "admin") return { error: "Admins only" };
  const m = await one(id);
  if (!m || m.owner_id === null || !m.submitted_at) return { error: "That request is no longer waiting" };
  const n = String(note ?? "").trim().slice(0, 300) || "Not added to the shared catalog.";
  await rows(sql`UPDATE car_models SET submitted_at = NULL, review_note = ${n} WHERE id = ${id}`);
  refresh();
  return { ok: true };
}
