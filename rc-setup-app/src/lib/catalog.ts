import "server-only";
import { sql } from "drizzle-orm";
import { currentUser, type CurrentUser } from "./currentUser";
import { rows } from "./rows";

/** The three simple lookup lists. Models reference them by name (car_models.<modelCol>). */
export const KINDS = {
  scales: {
    table: "scales",
    col: "label",
    modelCol: "scale",
    title: "Scales",
    one: "scale",
  },
  types: {
    table: "car_types",
    col: "name",
    modelCol: "car_class",
    title: "Car types",
    one: "car type",
  },
  manufacturers: {
    table: "manufacturers",
    col: "name",
    modelCol: "manufacturer",
    title: "Manufacturers",
    one: "manufacturer",
  },
} as const;
export type Kind = keyof typeof KINDS;
export const isKind = (k: string): k is Kind => k in KINDS;

export type CatalogItem = {
  id: string;
  name: string;
  sortOrder: number;
  system: boolean; // false = the racer's private addition
  canEdit: boolean;
  models: number; // model-years (visible to you) that use it
  website: string | null;
};

const raw = (s: string) => sql.raw(s);
/** System rows the admin may change, or the racer's own rows. */
export const canEditRow = (me: CurrentUser, ownerId: string | null) =>
  ownerId === me.id || (ownerId === null && me.role === "admin");

export async function listCatalog(
  kind: Kind,
  me?: CurrentUser,
): Promise<CatalogItem[]> {
  const u = me ?? (await currentUser());
  const k = KINDS[kind];
  const r = await rows<{
    id: string;
    name: string;
    sort_order: number;
    owner_id: string | null;
    models: number;
    website: string | null;
  }>(sql`
    SELECT t.id, t.${raw(k.col)} AS name, t.sort_order, t.owner_id,
           ${kind === "manufacturers" ? raw("t.website") : raw("NULL")} AS website,
           (SELECT count(*)::int FROM car_models m
             WHERE m.${raw(k.modelCol)} = t.${raw(k.col)} AND (m.owner_id IS NULL OR m.owner_id = ${u.id})) AS models
      FROM ${raw(k.table)} t
     WHERE t.owner_id IS NULL OR t.owner_id = ${u.id}
     ORDER BY (t.owner_id IS NOT NULL), t.sort_order, lower(t.${raw(k.col)})`);
  return r.map((x) => ({
    id: x.id,
    name: x.name,
    sortOrder: x.sort_order,
    system: x.owner_id === null,
    canEdit: canEditRow(u, x.owner_id),
    models: x.models,
    website: x.website,
  }));
}

/** A catalog model (a chassis racers build garage cars on), e.g. Xray X4 '26. */
export type CatalogModel = {
  id: string;
  manufacturer: string;
  name: string;
  type: string;
  scale: string | null;
  downloadsUrl: string | null;
  system: boolean;
  canEdit: boolean;
  hasSheet: boolean;
  cars: number; // garage cars built on it (all racers)
  setups: number;
  files: number;
  submittedAt: string | null; // a racer's own chassis suggested for the shared catalog
  reviewNote: string | null; // the admin's note when they declined it
};

export async function listModels(me?: CurrentUser): Promise<CatalogModel[]> {
  const u = me ?? (await currentUser());
  const r = await rows<{
    id: string;
    manufacturer: string;
    name: string;
    car_class: string;
    scale: string | null;
    downloads_url: string | null;
    owner_id: string | null;
    has_sheet: boolean;
    cars: number;
    setups: number;
    files: number;
    submitted_at: Date | null;
    review_note: string | null;
  }>(sql`
    SELECT m.id, m.manufacturer, m.name, m.car_class, m.scale, m.downloads_url, m.owner_id, m.submitted_at, m.review_note,
           EXISTS (SELECT 1 FROM setup_templates t WHERE t.car_model_id = m.id AND (t.sheet_name IS NOT NULL OR t.custom) AND t.owner_id IS NULL) AS has_sheet,
           (SELECT count(*)::int FROM garage_cars g WHERE g.chassis_model_id = m.id) AS cars,
           (SELECT count(*)::int FROM setups s WHERE s.car_model_id = m.id)
             + (SELECT count(*)::int FROM cars c JOIN setup_templates t ON t.id = c.template_id WHERE t.car_model_id = m.id) AS setups,
           (SELECT count(*)::int FROM model_files f WHERE f.car_model_id = m.id) AS files
      FROM car_models m
     WHERE m.owner_id IS NULL OR m.owner_id = ${u.id}
     ORDER BY lower(m.manufacturer), lower(m.name)`);
  return r.map((x) => ({
    id: x.id,
    manufacturer: x.manufacturer,
    name: x.name,
    type: x.car_class,
    scale: x.scale,
    downloadsUrl: x.downloads_url,
    system: x.owner_id === null,
    canEdit: canEditRow(u, x.owner_id),
    hasSheet: x.has_sheet,
    cars: x.cars,
    setups: x.setups,
    files: x.files,
    submittedAt: x.submitted_at ? new Date(x.submitted_at).toISOString() : null,
    reviewNote: x.review_note,
  }));
}
